# Instructor PDF library and student practice

## Instructor story

As an instructor, I want to keep private originals for all my courses so I can reuse them for MCQ or essay imports without finding and uploading the same document again.

1. Open **My PDF library** at `/instructor/library` in the instructor workspace or either question importer. Choose a course and a category, confirm permission and save a PDF.
2. Search names and courses or filter by course and type. Download, rename or delete an original. Deleting it leaves published questions intact.
3. **Extract text** saves a TXT copy under the PDF and offers a preview and download. TXT here is reading material. The existing question importers accept TXT only when it contains JSON.
4. **Convert to JSON** saves a private draft. Choose MCQ for question stems, options and source keys, Essay for clinical cases and lectures, or Page text for a page-by-page document. Only MCQ and essay JSON are intended for the question importers. Missing or incorrect source keys require review. Use **Attach JSON or TXT** to keep existing UTF-8 equivalents up to 10 MB each.
5. Choose the MCQ or essay importer and select **Use for review** on the saved sheet. Verify the destination and permission. Run inspection and review the answers.
6. Use **Save JSON with PDF** to keep corrected work as an additional copy. Download question JSON from review or continue to the existing publication step. JSON includes incomplete rows as drafts. Check the source, correct missing answers, and split oversized exports before re-importing. The export does not save publishing approvals or topic assignments.

## Access and operations

- Only the owner with the instructor role can access the originals and their metadata. The library does not publish course resources.
- A 50 MB per-file ceiling and a 5 GB per-instructor quota apply. The PDF extractor supports at most 200 pages. OCR quality depends on the source and installed language data.
- The API uses the existing persistent upload volume. Back up and restore the entire volume, including the sheet-library subdirectory and original PDF files. The mutation lock is per API instance. Multiple writers on separate servers would need shared coordination before scaling out.
- Saved sources pass through the authenticated browser into the existing inspection flow. There is no external drive connection or automatic publication. Each saved copy counts toward the quota. Deleting an individual copy leaves the PDF intact. Deleting the PDF removes all of its copies. Downloading alone does not save edits to the library.

## Student story

As a student, I want to see which material I selected, how many questions I can practise and what to do next. On Questions, choose a week and lectures or topics, then use **Review setup**. On My Bundles, focused practice uses one course. Semester finals show progress toward 40 MCQs in each of five courses. Tutor gives feedback after answers and Timed gives results at submission.
