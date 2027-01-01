/**
 * Fixed SQL used by the owner-facing admin pages. Every fragment here is a
 * module constant; request values are always passed as bound parameters.
 */
export enum StudentSegment {
  STOPPED = 'STOPPED',
  NEVER_STARTED = 'NEVER_STARTED',
  ENDS_SOON = 'ENDS_SOON',
}

/** Last time each student answered, solved a case or reviewed a card. */
const LAST_STUDIED = `
  SELECT studied.student_id, MAX(studied.at) AS last_studied_at FROM (
    SELECT attempt.student_id, MAX(answer.answered_at) AS at
      FROM student_answers answer JOIN test_attempts attempt ON attempt.id=answer.attempt_id
      GROUP BY attempt.student_id
    UNION ALL SELECT student_id, MAX(submitted_at) FROM essay_case_attempts GROUP BY student_id
    UNION ALL SELECT student_id, MAX(last_reviewed_at) FROM student_flashcard_progress GROUP BY student_id
  ) studied WHERE studied.at IS NOT NULL GROUP BY studied.student_id`;

/** Access that is open now and closes within a week, per bundle or plan. */
const ACCESS_ENDING = `
  SELECT student_id, MIN(expires_at) AS expires_at FROM (
    SELECT student_id, expires_at FROM bundle_enrollments
      WHERE status='ACTIVE' AND payment_status IN ('PAID','NOT_REQUIRED')
    UNION ALL SELECT student_id, expires_at FROM bundle_plan_grants
      WHERE status='ACTIVE' AND payment_status IN ('PAID','NOT_REQUIRED')
  ) access
  WHERE expires_at>CURRENT_TIMESTAMP AND expires_at<=CURRENT_TIMESTAMP + INTERVAL '7 days'
  GROUP BY student_id`;

/** Each active student with the segment facts the People page filters on. */
export const STUDENT_FACTS = `
  SELECT account.id, activity.last_studied_at, ending.expires_at AS access_ends_at,
    COALESCE(activity.last_studied_at<CURRENT_TIMESTAMP - INTERVAL '14 days',FALSE) AS is_stopped,
    (activity.last_studied_at IS NULL AND account.created_at<CURRENT_TIMESTAMP - INTERVAL '2 days') AS is_never_started,
    (ending.expires_at IS NOT NULL) AS is_ending
  FROM users account
  LEFT JOIN (${LAST_STUDIED}) activity ON activity.student_id=account.id
  LEFT JOIN (${ACCESS_ENDING}) ending ON ending.student_id=account.id
  WHERE account.role='STUDENT' AND account.status='ACTIVE'`;

export const SEGMENT_COLUMN: Record<StudentSegment, string> = {
  [StudentSegment.STOPPED]: 'is_stopped',
  [StudentSegment.NEVER_STARTED]: 'is_never_started',
  [StudentSegment.ENDS_SOON]: 'is_ending',
};

export const SEGMENT_COUNTS_SQL = `
  SELECT COUNT(*)::int AS students,
    COUNT(*) FILTER(WHERE is_stopped)::int AS stopped,
    COUNT(*) FILTER(WHERE is_never_started)::int AS never_started,
    COUNT(*) FILTER(WHERE is_ending)::int AS ends_soon,
    (SELECT COUNT(*) FROM users WHERE role='INSTRUCTOR')::int AS instructors,
    (SELECT COUNT(*) FROM users WHERE role='SYSTEM_ADMIN')::int AS admins,
    (SELECT COUNT(*) FROM users WHERE status='SUSPENDED')::int AS suspended,
    (SELECT COUNT(*) FROM users WHERE status='DEACTIVATED')::int AS deactivated,
    (SELECT COUNT(*) FROM users WHERE status='PENDING_VERIFICATION')::int AS unverified,
    (SELECT COUNT(DISTINCT user_id) FROM device_access_requests WHERE status='PENDING')::int AS device_requests
  FROM (${STUDENT_FACTS}) facts`;

/** Students waiting for an administrator: nobody on the team spoke last. */
export const AWAITING_ADMIN_SQL = `r.status NOT IN ('RESOLVED','CLOSED') AND COALESCE((
    SELECT last_message.author_role FROM feedback_messages last_message
    WHERE last_message.request_id=r.id AND last_message.deleted_at IS NULL
      AND last_message.kind IN ('COMMENT','STATUS')
    ORDER BY last_message.position DESC LIMIT 1),'STUDENT')<>'SYSTEM_ADMIN'`;

const PENDING_PAYMENTS = `
  SELECT enrollment.student_id, enrollment.bundle_id, NULL::text AS plan, NULL::text AS tier,
      enrollment.updated_at AS requested_at
    FROM bundle_enrollments enrollment WHERE enrollment.payment_status='PENDING'
  UNION ALL
  SELECT plan_grant.student_id, plan_grant.bundle_id, plan_grant.plan::text, plan_grant.tier::text,
      plan_grant.updated_at
    FROM bundle_plan_grants plan_grant WHERE plan_grant.payment_status='PENDING'`;

export const NEEDS_SQL = `
  SELECT
    (SELECT COUNT(*) FROM (${PENDING_PAYMENTS}) payment
      JOIN users account ON account.id=payment.student_id AND account.status='ACTIVE')::int AS payments,
    (SELECT COUNT(DISTINCT device_request.user_id) FROM device_access_requests device_request
      JOIN users account ON account.id=device_request.user_id AND account.status='ACTIVE'
      WHERE device_request.status='PENDING')::int AS device_requests,
    (SELECT COUNT(*) FROM feedback_requests r WHERE ${AWAITING_ADMIN_SQL})::int AS messages,
    (SELECT EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP-MIN(r.updated_at)))::int
      FROM feedback_requests r WHERE ${AWAITING_ADMIN_SQL}) AS oldest_message_seconds`;

export const PENDING_PAYMENTS_SQL = `
  SELECT payment.student_id, payment.bundle_id, payment.plan, payment.tier, payment.requested_at,
    account.full_name, account.email, bundle.title AS bundle_title
  FROM (${PENDING_PAYMENTS}) payment
  JOIN users account ON account.id=payment.student_id AND account.status='ACTIVE'
  JOIN bundles bundle ON bundle.id=payment.bundle_id
  ORDER BY payment.requested_at ASC LIMIT 100`;

export const IS_PENDING_PAYMENT_SQL = `
  SELECT 1 FROM (${PENDING_PAYMENTS}) payment
  WHERE payment.bundle_id=$1 AND payment.student_id=$2 AND payment.plan::text IS NOT DISTINCT FROM $3::text`;

/** Eight rolling seven-day windows, so today is never compared with a full week. */
export const WEEKLY_ACTIVE_SQL = `
  WITH studied AS (
    SELECT attempt.student_id, answer.answered_at AS at
      FROM student_answers answer JOIN test_attempts attempt ON attempt.id=answer.attempt_id
      WHERE answer.answered_at>CURRENT_TIMESTAMP - INTERVAL '56 days'
    UNION ALL SELECT student_id, submitted_at FROM essay_case_attempts
      WHERE submitted_at>CURRENT_TIMESTAMP - INTERVAL '56 days'
    UNION ALL SELECT student_id, last_reviewed_at FROM student_flashcard_progress
      WHERE last_reviewed_at>CURRENT_TIMESTAMP - INTERVAL '56 days'
    UNION ALL SELECT user_id, created_at FROM audit_logs
      WHERE action='REVIEW_FLASHCARDS' AND description LIKE '%SUCCEEDED'
        AND created_at>CURRENT_TIMESTAMP - INTERVAL '56 days'
  ), weeks AS (
    SELECT weeks_ago, CURRENT_TIMESTAMP - (weeks_ago+1)*INTERVAL '7 days' AS starts,
      CURRENT_TIMESTAMP - weeks_ago*INTERVAL '7 days' AS ends
    FROM generate_series(0,7) weeks_ago
  )
  SELECT weeks.weeks_ago::int, weeks.starts AS starts_at,
    COUNT(DISTINCT account.id)::int AS students
  FROM weeks
  LEFT JOIN studied ON studied.at>weeks.starts AND studied.at<=weeks.ends
  LEFT JOIN users account ON account.id=studied.student_id
    AND account.role='STUDENT' AND account.status='ACTIVE'
  GROUP BY weeks.weeks_ago, weeks.starts ORDER BY weeks.weeks_ago DESC`;

export const PAYERS_SQL = `
  WITH paid AS (
    SELECT student_id, paid_at FROM bundle_enrollments WHERE payment_status='PAID' AND paid_at IS NOT NULL
    UNION ALL SELECT student_id, paid_at FROM bundle_plan_grants WHERE payment_status='PAID' AND paid_at IS NOT NULL
  )
  SELECT COUNT(*)::int AS ever,
    COUNT(DISTINCT student_id) FILTER(WHERE paid_at>=date_trunc('month',CURRENT_TIMESTAMP))::int AS this_month,
    COUNT(DISTINCT student_id) FILTER(WHERE paid_at>=date_trunc('month',CURRENT_TIMESTAMP) - INTERVAL '1 month'
      AND paid_at<=CURRENT_TIMESTAMP - INTERVAL '1 month')::int AS last_month_same_day
  FROM paid`;

/**
 * A question is suspicious when at least eight students answered it and more
 * than half of them chose one option that the current key marks as wrong.
 * Only each student's first answer counts, so repeating a set cannot skew it.
 */
export const SUSPECT_ANSWERS_SQL = `
  WITH first_answers AS (
    SELECT DISTINCT ON (answer.question_id, attempt.student_id)
      answer.question_id, attempt.student_id, answer.selected_option_id
    FROM student_answers answer JOIN test_attempts attempt ON attempt.id=answer.attempt_id
    WHERE answer.selected_option_id IS NOT NULL
    ORDER BY answer.question_id, attempt.student_id, answer.answered_at ASC
  ), totals AS (
    SELECT question_id, COUNT(*)::int AS answered FROM first_answers GROUP BY question_id HAVING COUNT(*)>=8
  ), choices AS (
    SELECT first_answers.question_id, first_answers.selected_option_id, COUNT(*)::int AS chosen
    FROM first_answers JOIN totals ON totals.question_id=first_answers.question_id
    GROUP BY first_answers.question_id, first_answers.selected_option_id
  )
  SELECT question.id AS question_id, question.question_text, totals.answered, choices.chosen,
    picked.option_text AS popular_option,
    (SELECT string_agg(correct.option_text,' / ' ORDER BY correct.display_order)
      FROM mcq_options correct WHERE correct.question_id=question.id AND correct.is_correct) AS marked_correct,
    lecture.title AS lecture, course.course_name AS course,
    (SELECT MAX(notification.created_at) FROM notifications notification
      WHERE notification.target_url LIKE '/instructor/questions?%question=' || question.id::text) AS reported_at
  FROM choices
  JOIN totals ON totals.question_id=choices.question_id AND choices.chosen*2>totals.answered
  JOIN questions question ON question.id=choices.question_id AND question.is_active
  JOIN mcq_options picked ON picked.id=choices.selected_option_id AND NOT picked.is_correct
  JOIN topics topic ON topic.id=question.topic_id
  JOIN lectures lecture ON lecture.id=topic.lecture_id
  JOIN weeks week ON week.id=lecture.week_id
  JOIN courses course ON course.id=week.course_id
  ORDER BY choices.chosen::float/totals.answered DESC, totals.answered DESC LIMIT 20`;

export const EMPTY_LECTURES_SQL = `
  SELECT lecture.id, lecture.title, week.week_number,
    CASE WHEN week.show_number THEN NULL ELSE week.title END AS week_name, course.course_name AS course
  FROM lectures lecture
  JOIN weeks week ON week.id=lecture.week_id AND week.archived_at IS NULL
  JOIN courses course ON course.id=week.course_id AND course.is_active
  WHERE lecture.is_published AND NOT EXISTS (
    SELECT 1 FROM topics topic JOIN questions question ON question.topic_id=topic.id AND question.is_active
    WHERE topic.lecture_id=lecture.id)
  ORDER BY course.course_name, week.week_number, lecture.lecture_number LIMIT 200`;

export const MOST_STUDIED_SQL = `
  SELECT lecture.id, lecture.title, course.course_name AS course,
    COUNT(DISTINCT attempt.student_id)::int AS students
  FROM student_answers answer
  JOIN test_attempts attempt ON attempt.id=answer.attempt_id
  JOIN questions question ON question.id=answer.question_id
  JOIN topics topic ON topic.id=question.topic_id
  JOIN lectures lecture ON lecture.id=topic.lecture_id
  JOIN weeks week ON week.id=lecture.week_id
  JOIN courses course ON course.id=week.course_id
  WHERE answer.answered_at>CURRENT_TIMESTAMP - INTERVAL '30 days'
  GROUP BY lecture.id, lecture.title, course.course_name
  ORDER BY students DESC, lecture.title LIMIT 8`;

export const STUDENT_SUMMARY_SQL = `
  SELECT facts.last_studied_at,
    (SELECT COUNT(*) FROM student_answers answer JOIN test_attempts attempt ON attempt.id=answer.attempt_id
      WHERE attempt.student_id=$1 AND answer.is_correct IS NOT NULL)::int AS answered,
    (SELECT COUNT(*) FROM student_answers answer JOIN test_attempts attempt ON attempt.id=answer.attempt_id
      WHERE attempt.student_id=$1 AND answer.is_correct)::int AS correct,
    (SELECT course.course_name FROM student_answers answer
      JOIN test_attempts attempt ON attempt.id=answer.attempt_id
      JOIN questions question ON question.id=answer.question_id
      JOIN topics topic ON topic.id=question.topic_id
      JOIN lectures lecture ON lecture.id=topic.lecture_id
      JOIN weeks week ON week.id=lecture.week_id
      JOIN courses course ON course.id=week.course_id
      WHERE attempt.student_id=$1 GROUP BY course.course_name ORDER BY COUNT(*) DESC, course.course_name LIMIT 1) AS favourite_course,
    (SELECT MAX(paid_at) FROM (
      SELECT paid_at FROM bundle_enrollments WHERE student_id=$1 AND payment_status='PAID'
      UNION ALL SELECT paid_at FROM bundle_plan_grants WHERE student_id=$1 AND payment_status='PAID') paid) AS paid_at,
    (SELECT COUNT(*) FROM trusted_devices WHERE user_id=$1 AND status='ACTIVE')::int AS devices,
    account.max_active_devices AS max_devices
  FROM users account
  LEFT JOIN (${STUDENT_FACTS}) facts ON facts.id=account.id
  WHERE account.id=$1 AND account.role='STUDENT'`;

export const STUDENT_ACCESS_SQL = `
  SELECT bundle.title, access.plan, access.expires_at FROM (
    SELECT bundle_id, NULL::text AS plan, expires_at FROM bundle_enrollments
      WHERE student_id=$1 AND status='ACTIVE' AND payment_status IN ('PAID','NOT_REQUIRED')
    UNION ALL SELECT bundle_id, plan::text, expires_at FROM bundle_plan_grants
      WHERE student_id=$1 AND status='ACTIVE' AND payment_status IN ('PAID','NOT_REQUIRED')
  ) access JOIN bundles bundle ON bundle.id=access.bundle_id
  WHERE access.expires_at IS NULL OR access.expires_at>CURRENT_TIMESTAMP
  ORDER BY access.expires_at ASC NULLS LAST, bundle.title LIMIT 20`;

/** Active students of one segment who have not had this reminder for three days. */
const reminderRecipients = (condition: string) => `
  SELECT facts.id, EXISTS (
      SELECT 1 FROM user_notifications inbox JOIN notifications notification ON notification.id=inbox.notification_id
      WHERE inbox.user_id=facts.id AND notification.title=$1
        AND inbox.created_at>CURRENT_TIMESTAMP - INTERVAL '3 days') AS recently_reminded
  FROM (${STUDENT_FACTS}) facts WHERE ${condition}`;

export const REMINDER_SEGMENT_SQL: Record<StudentSegment, string> = {
  [StudentSegment.STOPPED]: reminderRecipients('facts.is_stopped'),
  [StudentSegment.NEVER_STARTED]: reminderRecipients('facts.is_never_started'),
  [StudentSegment.ENDS_SOON]: reminderRecipients('facts.is_ending'),
};
export const REMINDER_STUDENT_SQL = reminderRecipients('facts.id=$2');

export const QUESTION_DOCTORS_SQL = `
  SELECT question.id, question.question_text, topic.id AS topic_id, lecture.id AS lecture_id,
    lecture.title AS lecture, week.id AS week_id, week.course_id,
    ARRAY(SELECT DISTINCT doctor.id::text FROM users doctor
      WHERE doctor.role='INSTRUCTOR' AND doctor.status='ACTIVE' AND (doctor.id=question.created_by
        OR EXISTS (SELECT 1 FROM course_instructors assigned
          WHERE assigned.course_id=week.course_id AND assigned.instructor_id=doctor.id))) AS doctor_ids
  FROM questions question
  JOIN topics topic ON topic.id=question.topic_id
  JOIN lectures lecture ON lecture.id=topic.lecture_id
  JOIN weeks week ON week.id=lecture.week_id
  WHERE question.id=$1`;
