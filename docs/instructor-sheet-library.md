# Instructor PDF library and student practice

## Instructor story

As an instructor, I want to keep private originals for all my courses so I can reuse them for MCQ or essay imports without finding and uploading the same document again.

1. Open **My PDF library** in the instructor workspace or either question importer. Choose a course and a category, confirm permission and save a PDF.
2. Search names and courses or filter by course and type. Download, rename or delete an original. Deleting it leaves published questions intact.
3. **Extract text** previews the text and offers a TXT download. TXT here is reading material. The existing question importers accept TXT only when it contains JSON.
4. Choose the MCQ or essay importer and select **Use for review** on the saved sheet. Verify the destination and permission. Run inspection and review the answers.
5. Download question JSON from review or continue to the existing publication step. JSON includes incomplete rows as drafts. Check the source, correct missing answers, and split oversized exports before re-importing. The export does not save publishing approvals or topic assignments.

## Access and operations

- Only the owner with the instructor role can access the originals and their metadata. The library does not publish course resources.
- A 50 MB per-file ceiling and a 5 GB per-instructor quota apply. The PDF extractor supports at most 200 pages. OCR quality depends on the source and installed language data.
- The API uses the existing persistent upload volume. Back up and restore the entire volume, including the sheet-library subdirectory and original PDF files. The mutation lock is per API instance. Multiple writers on separate servers would need shared coordination before scaling out.
- Saved sources pass through the authenticated browser into the existing inspection flow. There is no external drive connection or automatic publication. Text and JSON exports are downloads.

## Student story

As a student, I want to see which material I selected, how many questions I can practise and what to do next. On Questions, choose a week and lectures or topics, then use **Review setup**. On My Bundles, focused practice uses one course. Semester finals show progress toward 40 MCQs in each of five courses. Tutor gives feedback after answers and Timed gives results at submission.
