# Table Plan

Plan any meal: menu, recipe links, scaled shopping list, what you already have, and a prep timeline.
Plain HTML/JS, no build step. GitHub Pages + Supabase.

## Try it now (local mode)
Unzip and open `index.html`. Data stays in that browser. To move it later, use **Data > Export backup**,
then import the file after connecting Supabase.

## Connect Supabase
1. **SQL Editor:** run `supabase/schema.sql`.
2. Add everyone who should have access (they all share the same menus):
   `insert into mp_members (email) values ('you@example.com');`
3. **Authentication > Users:** add a user with a password for each of those emails (skip any who already exist).
   Access depends on the email address, so keep "Confirm email" ON. If nothing else in this
   Supabase project needs public sign-ups, turn them off.
4. Put the Project URL and anon/publishable key in `config.js`. Never use the service_role key.

## Recipes from links (only in Supabase mode)
Browsers generally can't read other websites directly, so this runs as an Edge Function.
With the Supabase CLI, from this folder:

    supabase login
    supabase functions deploy import-recipe --project-ref YOUR_PROJECT_REF

Or create a function called `import-recipe` in the dashboard and paste in `supabase/functions/import-recipe/index.ts`.
Then open a dish, add its link, press **Get recipe from link**, check the result and **Save**.
It brings in the photo, ingredients, method, servings and times where the site publishes them as structured
recipe data. Some sites don't, or block requests; paste the details into the dish instead.
It only works for signed-in members. Photos are linked from the original site, not copied, so one can stop
showing if the site moves or blocks it.

## Upgrading from the first version
Run `supabase/schema.sql` again (it keeps your data), redeploy the function, and replace the app files
but **keep your own `config.js`**. In local mode, export a backup first. If your menus are missing in the new
version, import that backup.

## Host on GitHub Pages
Push these files to a repository, then **Settings > Pages > Deploy from a branch > main / root**.

## Planning flow
1. **New menu > Setup:** date, guests, serving times, dietary needs, equipment.
2. **Menu:** paste dish names. Open **Plan dish** to add a link, ingredients and prep steps.
3. **Pantry:** list staples. **Shopping:** mark Buy / Have / Bought.
4. **Planner:** dishes down the left, days across. Add, edit or drag jobs. A make-ahead job can be spread
   over several days (soaking, marinating); the bar stops at the event day.
5. **Timeline:** the same jobs as a checklist in time order; equipment clashes are flagged.

## Good to know
- Matching ingredients combine by name. "lemon" and "lemon juice" stay separate.
- g/kg and ml/l combine. Spoons, cups and imperial units are not converted.
- Pasted ranges ("2-3") use the higher number. Check anything unusual after pasting.
- Dietary checks rely on your tags and word matching. They are not an allergy guarantee.
- Clash checks ignore shelf and tray space, and cover on-the-day steps only. Ovens within 10°C are treated as shareable.
- Jobs belong to the dish, so moving one in the Planner also moves it on other menus using that dish.
- Editing a saved dish affects every menu using it, past ones too. Use **Save as a new copy** for variations.
- Needs a connection in Supabase mode. If two people edit the same item, the last save wins; reload to see others' changes.
