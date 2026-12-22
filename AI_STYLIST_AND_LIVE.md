# Turn on the AI stylist and ModTok Live: step by step

Do the steps in order. Each one is safe for people using the app today. Nothing changes in the
app until the new build is installed.

**You can build before LiveKit is ready.** ModTok Live stays hidden in the app (no LIVE button,
no Go live card) until the LiveKit keys are saved in step 6. Do steps 1, 2 and 5, then build;
Style me works right away. When you do steps 3 and 6 later, Live appears in the same build,
with no new build needed.

## Step 1. Merge the code
1. Open https://github.com/NATHALIEBENARROCH/ModTok/pull/36
2. Click **Merge pull request**, then **Confirm merge**.

(Merge PR 32 and PR 35 first if they aren't merged yet.)

## Step 2. Set up the database (1 file)
1. Open supabase.com, sign in, and open the **ModTok** project.
2. In the left menu, click **SQL Editor**, then **+ New query**.
3. Open the file **ai-stylist-and-live.sql** (in the project folder `v1.4-live`). Select all of it (Cmd+A), copy it (Cmd+C), and paste it (Cmd+V) into the SQL Editor.
4. Click **Run** (bottom right). You should see "Success. No rows returned".

## Step 3. Create the free LiveKit account (the live video)
1. Open https://cloud.livekit.io and click **Sign up** (you can use info@modtokapp.com). Start on the free plan.
2. When it asks for a project name, type **ModTok**.
3. In the left menu, click **Settings**, then **API keys**, then **Create key**. Name it **ModTok app**.
4. Keep that page open: you need 3 things from it in the next step: the **URL** (starts with `wss://`), the **API key** (starts with `API`) and the **secret**.

## Step 4. (Recommended) Create the Claude API key (the AI stylist)
"Style me" already works without this, with a simpler built-in stylist. With the key, the outfits are much smarter.
1. Open https://console.anthropic.com and sign up (this is separate from your Claude account).
2. Click **Billing** and add $10 of credit. Each "Style me" costs about 2 to 4 cents.
3. Click **API keys**, then **Create key**. Name it **ModTok stylist** and copy the key (starts with `sk-ant-`).

## Step 5. Get the new code and turn on the servers
Open **Terminal**, paste this line and press Enter (it takes about a minute):

    cd ~/Developer/modtok && git checkout main && git pull && npx --yes supabase@latest functions deploy ai-stylist live-auction marketplace-webhook --project-ref nfklspshcnthsoholtjc

You should see "Deployed Functions" for all three.

## Step 5b. Test mode (do this BEFORE saving the LiveKit keys)
Live stays visible only to your test accounts until you open it to everyone.
1. Supabase > SQL Editor > New query: paste `supabase/v1_14_live_test_mode.sql`, click Run.
2. New query: paste `live-test-mode.sql` (your test accounts), click Run. It lists the testers.
3. Deploy the function: `cd ~/Developer/modtok && git pull && npx --yes supabase@latest functions deploy live-auction --project-ref nfklspshcnthsoholtjc`
4. Later, to open Live to everyone: run `open-live-to-everyone.sql`.

## Step 6. Save the keys in Supabase
Paste this line in Terminal and press Enter:

    cd ~/Developer/modtok && bash scripts/set-live-keys.sh

It asks for the LiveKit URL, API key and secret (Step 3), then the Claude key (Step 4; just press Return if you skipped it). Paste each one and press Return. The secret keys don't show while you paste; that's normal. It ends with "DONE. The keys are saved."

## Step 7. New build for TestFlight
Live video needs a new build (it adds the video module). First paste this in Terminal and press Enter, to get the new pieces (live video, and the Instagram sharing from PR 35):

    cd ~/Developer/modtok && npm install

When it finishes, paste this and press Enter:

    cd ~/Developer/modtok && EAS_NO_VCS=1 npx eas-cli build -p ios --profile production

If it asks to set up credentials for **Add to ModTok** (the new share extension from PR 35), answer **Yes** (press Enter) to every question. It takes about 20 minutes. When it says "Build finished", paste this and press Enter:

    cd ~/Developer/modtok && EAS_NO_VCS=1 npx eas-cli submit -p ios --latest

(If Apple asks for a code: iPhone Settings > your name > Sign-In & Security > Get Verification Code.)

## Step 8. Try it on your iPhone
**Style me:** Style tab > **Style me** > pick an occasion and the weather > **Style me**. Try **Wear this**, **Try it on** and **Save** on a look, and tap an item under **Complete the look**.

**ModTok Live** (you need 2 accounts, for example your phone and a friend's):
1. On your seller account: Sell tab > tap the black **Go live from your closet** card. On the ModTok Live page, tap it again at the top, then pick 2 pieces, keep or change the starting bids > **Go live**. Allow the camera and microphone.
2. On the second account: Marketplace > red **LIVE** button > tap your show. Tap **Bid**: the first time it asks for a card and address (**Set up**).
3. On the seller phone: tap the **items** button > **Start** on a piece. The second phone bids. When the countdown ends, the winner sees "won it".
4. On the seller phone: **End** > **End show**. The winner's card is charged once, with one shipping fee. The sale appears in **My Sales** like any order, with the label.
5. During a show, tap any chat message: you see **Report**, **Block** and (for the host, or your own message) **Remove message**. A report arrives by email at info@modtokapp.com like Report a problem.

Real cards are charged (Stripe is live). For a test, bid low (for example a starting bid of 1) and refund it from My Sales or the Stripe dashboard afterwards.

## When you submit to Apple
Add this to the App Review notes:
"ModTok Live lets sellers auction their own physical clothing on live video. Payments are for physical goods shipped to the buyer, processed by Stripe (guideline 3.1.3(e)). Live video uses LiveKit. In every live show, anyone can tap a chat message to Report it (sent to the ModTok team, reviewed within 24 hours) or Block the person, and can report or block the host from the ... button. Hosts can remove any message in their show, and blocked people cannot chat or bid in that seller's shows."

## Costs
- LiveKit: free to start; around $130 to $160 a month once there are about 30 shows a month with 50 viewers each.
- Claude (Style me): about 2 to 4 cents per request, at most 30 per person per day and 2,000 a day overall (change with the secrets `AI_STYLIST_DAILY_LIMIT` and `AI_STYLIST_GLOBAL_LIMIT`).
