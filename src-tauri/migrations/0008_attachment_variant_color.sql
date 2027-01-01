-- Allow product photos to be optionally tagged to a specific color variant.
ALTER TABLE attachments ADD COLUMN variant_color TEXT;
