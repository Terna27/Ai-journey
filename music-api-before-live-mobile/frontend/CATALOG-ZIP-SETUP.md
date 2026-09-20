# Catalog ZIP import and drag-and-drop

Select an artist on Admin → Catalog. The Import catalog ZIP panel uses that
artist for all releases in the package.

1. Download the CSV template from the panel.
2. Edit its sample metadata. Save it as catalog.csv at the ZIP root.
3. Include audio and artwork at the exact relative paths in the CSV.
4. Drop the ZIP into the panel or use Browse.
5. Choose Upload and validate ZIP. Inspect the report.
6. When READY, choose Import validated catalog.
7. Imported releases remain drafts; review them before publishing.

The example references artwork/cover.jpg and audio/track-01.wav. Supply your
own licensed files. Both artwork dimensions must be at least 1000 pixels.
The browser limit is 2 GiB compressed; the backend can enforce a lower limit.

The activity bar is indeterminate: it indicates uploading/validation or
execution, not a measured upload percentage. Keep the page open.
Save the import ID. If execution is interrupted, the Resume section submits
that same ID; the backend determines whether its current state allows execution.
Do not create another import blindly after an execution timeout.

Existing artwork, artist image/video, single-master and multi-master selectors
also support drag-and-drop. Their existing media validators still run.

Required backend routes:
- POST /api/v1/admin/catalog/imports
- POST /api/v1/admin/catalog/imports/{id}/package
- POST /api/v1/admin/catalog/imports/{id}/execute

Private R2 configuration is used by the backend's package staging route.
No storage credentials are sent to the frontend. This frontend patch does not
migrate individual media uploads to R2 or fix unrelated provider upload errors.

Verification: production frontend build passed. Actual R2 uploads still require
verification with your running backend and configured account.
