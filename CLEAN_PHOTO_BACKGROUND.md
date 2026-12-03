# Clean up background (clothing photos)

After you take or choose a photo of a clothing item, tap **Clean up background**.
ModTok cuts the item out, trims it, and centres it on a clean white background.
**Undo clean-up** goes back to the original photo.

It uses FASHN's background removal (the same FASHN account and key as virtual try-on),
1 credit per photo. Each person gets 30 clean-ups a day and ModTok as a whole 1,000 a day,
so the bill stays capped. Failed clean-ups don't count.

## Turn it on (one time)

1. In Supabase, open **SQL Editor**, paste all of `supabase/v1_2_clean_photo.sql`, click **Run**.
2. In Terminal on the Mac:

   ```
   cd ~/Developer/modtok && npx --yes supabase@latest functions deploy remove-background --project-ref nfklspshcnthsoholtjc
   ```

3. Build the app again (the button lives in the app, so it needs a new build):

   ```
   cd ~/Developer/modtok && EAS_NO_VCS=1 npx eas-cli build -p ios --profile production
   ```

Optional limits (Supabase secrets): `PHOTO_CLEANUP_DAILY_LIMIT` (default 30),
`PHOTO_CLEANUP_GLOBAL_LIMIT` (default 1000).
