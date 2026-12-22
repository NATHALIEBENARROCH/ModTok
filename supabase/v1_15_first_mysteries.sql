-- ============================================================
-- ModTok: the first 15 Mod Mysteries. Seven stars first, Timothée Chalamet on the first day,
-- then eight from history (famous people and the evolution of fashion).
-- Run once in Supabase > SQL Editor, AFTER v1_14_guess_who_wore_this.sql and after the web
-- page is published (the pictures are on modtokapp.com).
--
-- They fill the next days without a mystery, starting today, one a day. Outfits you already
-- planned keep their day. Running it again adds nothing twice.
-- Pictures: the stars' pieces are similar pieces made on a computer by ModTok, plus one CC0
-- museum photo, with no photo of the star. The history pictures are public domain or CC0, with sources in the website's
-- images/mystery/SOURCES.md.
-- ============================================================
with mysteries (n, kind, image_urls, clue, choices, answer_index, reveal_text, reveal_link, reveal_image_url, credit, fr) as (
  values
  (0, 'who', array['https://modtokapp.com/images/mystery/art/006a4b2cd341e9.jpg', 'https://modtokapp.com/images/mystery/art/26c97f7717e0b4.jpg', 'https://modtokapp.com/images/mystery/art/3e12f9b27e9100.jpg'],
   'Venice, September 2022. The surprise was at the back. (Similar pieces, not the originals.)',
   array['Harry Styles', 'Jared Leto', 'Timothée Chalamet', 'Billy Porter'], 2,
   'He wore this custom red Haider Ackermann look, open all the way down the back, to the premiere of Bones and All at the Venice Film Festival on September 2, 2022. He finished it with black heeled boots.',
   'https://www.yahoo.com/lifestyle/timoth-e-chalamet-matches-red-193621247.html', null,
   'Similar pieces, made on a computer by ModTok, not the original clothes. Timothée Chalamet is not affiliated with ModTok.',
   '{"choices": ["Harry Styles", "Jared Leto", "Timothée Chalamet", "Billy Porter"], "clue": "Venise, septembre 2022. La surprise était dans le dos. (Pièces similaires, pas les originales.)", "text": "Il portait cette tenue rouge sur mesure de Haider Ackermann, entièrement ouverte dans le dos, à la première de Bones and All à la Mostra de Venise, le 2 septembre 2022, avec des bottes noires à talon. Images de pièces similaires créées par ordinateur par ModTok, sans lien avec la star."}'::jsonb),
  (1, 'who', array['https://modtokapp.com/images/mystery/art/adab1821324f4d.jpg', 'https://modtokapp.com/images/mystery/art/72899902cd2bdf.jpg'],
   'The first look of a very, very long concert. (Similar pieces, not the originals.)',
   array['Taylor Swift', 'Beyoncé', 'Katy Perry', 'Dua Lipa'], 0,
   'She opened the Eras Tour in March 2023 in a rhinestone Versace bodysuit and sparkling knee-high Christian Louboutin boots. The tour ran for 149 shows, until December 2024.',
   'https://fashionista.com/2023/03/taylor-swift-the-eras-tour-outfits-costumes', null,
   'Similar pieces, made on a computer by ModTok, not the original clothes. Taylor Swift is not affiliated with ModTok.',
   '{"choices": ["Taylor Swift", "Beyoncé", "Katy Perry", "Dua Lipa"], "clue": "La première tenue d’un très, très long concert. (Pièces similaires, pas les originales.)", "text": "Elle a ouvert la tournée Eras en mars 2023 en body Versace couvert de strass et bottes scintillantes Christian Louboutin. La tournée a compté 149 concerts, jusqu’en décembre 2024. Images de pièces similaires créées par ordinateur par ModTok, sans lien avec la star."}'::jsonb),
  (2, 'who', array['https://modtokapp.com/images/mystery/art/16a5cf16cd0a7c.jpg', 'https://modtokapp.com/images/mystery/art/eac5af3cfed7b6.jpg'],
   'Grammy Awards, February 2000. Everybody went online to look for it. (Similar pieces, not the originals.)',
   array['Mariah Carey', 'Shakira', 'Christina Aguilera', 'Jennifer Lopez'], 3,
   'She wore this Versace dress to the Grammy Awards on February 23, 2000. So many people searched for it that former Google boss Eric Schmidt later said it helped inspire Google Images.',
   'https://blog.google/products/search/18-years-after-google-images-versace-jungle-print-dress-back/', null,
   'Similar pieces, made on a computer by ModTok, not the original clothes. Jennifer Lopez is not affiliated with ModTok.',
   '{"choices": ["Mariah Carey", "Shakira", "Christina Aguilera", "Jennifer Lopez"], "clue": "Grammy Awards, février 2000. Tout le monde l’a cherchée sur Internet. (Pièces similaires, pas les originales.)", "text": "Elle portait cette robe Versace aux Grammy Awards le 23 février 2000. Tant de gens l’ont cherchée en ligne qu’elle a contribué à inspirer Google Images, selon Eric Schmidt, ancien patron de Google. Images de pièces similaires créées par ordinateur par ModTok, sans lien avec la star."}'::jsonb),
  (3, 'who', array['https://modtokapp.com/images/mystery/art/14256e5f93660d.jpg', 'https://modtokapp.com/images/mystery/art/0911c6d61b0952.jpg'],
   'Met Gala, 2015. It took three people to carry the train. (Similar pieces, not the originals.)',
   array['Beyoncé', 'Rihanna', 'Kim Kardashian', 'Nicki Minaj'], 1,
   'Chinese designer Guo Pei made this embroidered yellow gown trimmed with fur. It weighs about 25 kg (55 lb) and took around 20 months to make. She found it online while preparing for that year’s China theme.',
   'https://fashionmagazine.com/style/rihanna-met-gala-guo-pei/', null,
   'Similar pieces, made on a computer by ModTok, not the original clothes. Rihanna is not affiliated with ModTok.',
   '{"choices": ["Beyoncé", "Rihanna", "Kim Kardashian", "Nicki Minaj"], "clue": "Gala du Met, 2015. Il fallait trois personnes pour porter la traîne. (Pièces similaires, pas les originales.)", "text": "La créatrice chinoise Guo Pei a signé cette robe jaune brodée, bordée de fourrure. Elle pèse environ 25 kg et a demandé une vingtaine de mois de travail. Rihanna l’a trouvée en ligne en se préparant pour le gala, consacré cette année-là à la Chine. Images de pièces similaires créées par ordinateur par ModTok, sans lien avec la star."}'::jsonb),
  (4, 'who', array['https://modtokapp.com/images/mystery/art/9f434b4ea3149d.jpg', 'https://modtokapp.com/images/mystery/art/348703cd853ac9.jpg', 'https://modtokapp.com/images/mystery/art/7e0f7d56a7be67.jpg'],
   'Met Gala, 2019. Two ears, one pearl. (Similar pieces, not the originals.)',
   array['Shawn Mendes', 'Jared Leto', 'Harry Styles', 'Nick Jonas'], 2,
   'He co-chaired the 2019 Met Gala in a sheer black Gucci look with a big bow, heeled boots and a single pearl earring. His ear was reportedly pierced just the day before.',
   'https://www.bustle.com/p/harry-styles-2019-met-gala-outfit-included-a-sheer-jumpsuit-pearl-earrings-heels-17235219', null,
   'Similar pieces, made on a computer by ModTok, not the original clothes. Harry Styles is not affiliated with ModTok.',
   '{"choices": ["Shawn Mendes", "Jared Leto", "Harry Styles", "Nick Jonas"], "clue": "Gala du Met, 2019. Deux oreilles, une seule perle. (Pièces similaires, pas les originales.)", "text": "Il coprésidait le gala du Met 2019 dans une tenue Gucci noire et transparente à grand nœud, avec des bottines à talons et une seule boucle d’oreille en perle. Son oreille aurait été percée la veille. Images de pièces similaires créées par ordinateur par ModTok, sans lien avec la star."}'::jsonb),
  (5, 'who', array['https://modtokapp.com/images/mystery/art/8aaf7004d9f76e.jpg', 'https://modtokapp.com/images/mystery/art/eb9ef9e660c62c.jpg'],
   'Met Gala, 2018. Inspired by a French heroine. (Similar pieces, not the originals.)',
   array['Zendaya', 'Blake Lively', 'Ariana Grande', 'Katy Perry'], 0,
   'She wore this custom Versace gown, inspired by armour and chainmail, to the 2018 Met Gala. It was a tribute to Joan of Arc, for an evening about fashion and the Catholic imagination.',
   'https://www.marieclaire.com/beauty/a20271733/zendaya-met-gala-2018-joan-of-arc', null,
   'Similar pieces, made on a computer by ModTok, not the original clothes. Shoulder armour: The Metropolitan Museum of Art, CC0. Zendaya is not affiliated with ModTok.',
   '{"choices": ["Zendaya", "Blake Lively", "Ariana Grande", "Katy Perry"], "clue": "Gala du Met, 2018. Inspirée d’une héroïne française. (Pièces similaires, pas les originales.)", "text": "Elle portait cette robe Versace sur mesure, inspirée des armures et des cottes de mailles, au gala du Met 2018. C’était un hommage à Jeanne d’Arc, pour une soirée consacrée à la mode et à l’imaginaire catholique. Images de pièces similaires créées par ordinateur par ModTok (épaulière : The Metropolitan Museum of Art, CC0), sans lien avec la star."}'::jsonb),
  (6, 'who', array['https://modtokapp.com/images/mystery/art/7278df0039105f.jpg', 'https://modtokapp.com/images/mystery/art/71933f19e99e5a.jpg', 'https://modtokapp.com/images/mystery/art/0b24fa7356a38b.jpg', 'https://modtokapp.com/images/mystery/art/84e6078b5d72cd.jpg'],
   'MTV Video Music Awards, 2010. Keep refrigerated. (Similar pieces, not the originals.)',
   array['Katy Perry', 'Nicki Minaj', 'Björk', 'Lady Gaga'], 3,
   'The dress, hat, boots and bag were real raw beef, designed by Franc Fernandez. She wore them on September 12, 2010 to accept Video of the Year for “Bad Romance”, and said the look was about fighting for what you believe in.',
   'https://en.wikipedia.org/wiki/Meat_dress_of_Lady_Gaga', null,
   'Similar pieces, made on a computer by ModTok, not the original clothes. Lady Gaga is not affiliated with ModTok.',
   '{"choices": ["Katy Perry", "Nicki Minaj", "Björk", "Lady Gaga"], "clue": "MTV Video Music Awards, 2010. À conserver au réfrigérateur. (Pièces similaires, pas les originales.)", "text": "La robe, le chapeau, les bottes et le sac étaient en vrai bœuf cru, une création de Franc Fernandez. Elle les portait le 12 septembre 2010 pour recevoir le prix de la vidéo de l’année pour « Bad Romance ». Son message : se battre pour ses convictions. Images de pièces similaires créées par ordinateur par ModTok, sans lien avec la star."}'::jsonb),
  (7, 'who', array['https://modtokapp.com/images/mystery/0a31331db5c6c3.jpg', 'https://modtokapp.com/images/mystery/7cd10040b0e262.jpg', 'https://modtokapp.com/images/mystery/cd502643d1bda9.jpg'],
   'Slashed sleeves, a jewelled doublet and very wide shoulders.',
   array['Francis I of France', 'Henry VIII', 'William Shakespeare', 'Ivan the Terrible'], 1,
   'King of England from 1509 to 1547, he dressed to look as wide and powerful as possible. The cuts in the sleeves, called slashing, let the white shirt puff through.',
   'https://en.wikipedia.org/wiki/Portrait_of_Henry_VIII', 'https://modtokapp.com/images/mystery/6d5d840c29b7f5.jpg',
   'Workshop of Hans Holbein the Younger, about 1540–47. Public domain.',
   '{"choices": ["François Ier", "Henri VIII", "William Shakespeare", "Ivan le Terrible"], "clue": "Manches à crevés, pourpoint couvert de bijoux et épaules très larges.", "text": "Roi d’Angleterre de 1509 à 1547, il s’habillait pour paraître le plus large et le plus puissant possible. Les fentes des manches, les crevés, laissaient bouffer la chemise blanche."}'::jsonb),
  (8, 'who', array['https://modtokapp.com/images/mystery/832054319e3fa2.jpg', 'https://modtokapp.com/images/mystery/3af7e9eff9c7fe.jpg', 'https://modtokapp.com/images/mystery/48ca78740a79bb.jpg'],
   'Blue-grey silk, lace and a striped bow, painted in 1783.',
   array['Catherine the Great', 'Madame de Pompadour', 'Jane Austen', 'Marie Antoinette'], 3,
   'This portrait replaced one that shocked Paris a few weeks earlier: the queen of France had posed in a simple white muslin dress. For the second version she wore French silk.',
   'https://en.wikipedia.org/wiki/Marie_Antoinette_with_a_Rose', 'https://modtokapp.com/images/mystery/d6a5bec90327fa.jpg',
   'Élisabeth Louise Vigée Le Brun, Marie Antoinette with a Rose, 1783. Public domain.',
   '{"choices": ["Catherine II de Russie", "Madame de Pompadour", "Jane Austen", "Marie-Antoinette"], "clue": "Soie gris-bleu, dentelle et nœud rayé, peints en 1783.", "text": "Ce portrait en a remplacé un autre qui avait choqué Paris peu avant : la reine y posait dans une simple robe de mousseline blanche. Pour la seconde version, elle porte de la soie française."}'::jsonb),
  (9, 'who', array['https://modtokapp.com/images/mystery/d6b99754d79c64.jpg', 'https://modtokapp.com/images/mystery/352a31b61ed6e1.jpg', 'https://modtokapp.com/images/mystery/956ee48b970ed7.jpg'],
   'A velvet jacket, knee breeches and a book, New York, 1882.',
   array['Oscar Wilde', 'Charles Dickens', 'Mark Twain', 'Vincent van Gogh'], 0,
   'The Irish writer wore velvet and silk stockings on his lecture tour of North America, when most men wore dark suits. People came as much to see his clothes as to hear him.',
   'https://en.wikipedia.org/wiki/Oscar_Wilde', 'https://modtokapp.com/images/mystery/0331fee2552ebc.jpg',
   'Napoleon Sarony, 1882. The Metropolitan Museum of Art. Public domain.',
   '{"choices": ["Oscar Wilde", "Charles Dickens", "Mark Twain", "Vincent van Gogh"], "clue": "Veste de velours, culotte courte et un livre, New York, 1882.", "text": "L’écrivain irlandais portait velours et bas de soie pendant sa tournée de conférences en Amérique du Nord, alors que la plupart des hommes étaient en costume sombre. On venait autant voir ses vêtements que l’écouter."}'::jsonb),
  (10, 'who', array['https://modtokapp.com/images/mystery/91066e326245eb.jpg', 'https://modtokapp.com/images/mystery/42fe41a6c5e663.jpg', 'https://modtokapp.com/images/mystery/e847b16a0e1249.jpg'],
   'Look at the heels.',
   array['Peter the Great', 'Johann Sebastian Bach', 'Louis XIV', 'Charles II of England'], 2,
   'The Sun King loved heels, and red ones became the mark of nobles in favour at his court in Versailles. Three centuries later, red soles still mean luxury.',
   'https://en.wikipedia.org/wiki/Louis_XIV', 'https://modtokapp.com/images/mystery/e79d9c8250822c.jpg',
   'Hyacinthe Rigaud and workshop, after 1701. Public domain.',
   '{"choices": ["Pierre le Grand", "Jean-Sébastien Bach", "Louis XIV", "Charles II d’Angleterre"], "clue": "Regardez les talons.", "text": "Le Roi-Soleil adorait les talons, et le talon rouge est devenu la marque des nobles en faveur à sa cour de Versailles. Trois siècles plus tard, la semelle rouge évoque toujours le luxe."}'::jsonb),
  (11, 'when', array['https://modtokapp.com/images/mystery/98abfeb4709515.jpg', 'https://modtokapp.com/images/mystery/6ae9ff91fb047a.jpg', 'https://modtokapp.com/images/mystery/139174ef2ba7c5.jpg'],
   'Green silk, beads, and no waist at all.',
   array['1890s', '1920s', '1950s', '1970s'], 1,
   'A dress from 1925–26 by Callot Soeurs, a Paris fashion house run by sisters. The loose, straight shape left the corset look behind.',
   'https://en.wikipedia.org/wiki/Callot_Soeurs', 'https://modtokapp.com/images/mystery/4911841842ee99.jpg',
   'Callot Soeurs, 1925–26. The Metropolitan Museum of Art. Public domain (CC0).',
   '{"choices": ["Années 1890", "Années 1920", "Années 1950", "Années 1970"], "clue": "Soie verte, perles, et aucune taille marquée.", "text": "Une robe de 1925-1926 signée Callot Sœurs, une maison de couture parisienne dirigée par des sœurs. Sa coupe droite et ample tournait le dos à la silhouette corsetée."}'::jsonb),
  (12, 'who', array['https://modtokapp.com/images/mystery/e60805cb03f03b.jpg', 'https://modtokapp.com/images/mystery/90f633c3219a2a.jpg', 'https://modtokapp.com/images/mystery/bfabfe6b130198.jpg'],
   'Ropes of pearls, and a hand on the globe.',
   array['Mary, Queen of Scots', 'Catherine de’ Medici', 'Elizabeth I', 'Isabella of Castile'], 2,
   'Painted after England defeated the Spanish Armada in 1588. The pearls stood for purity, and the hand on the globe for the power she wanted the world to see.',
   'https://en.wikipedia.org/wiki/Armada_Portrait', 'https://modtokapp.com/images/mystery/8a03ab1e8e26ea.jpg',
   'The Armada Portrait, about 1588, artist unknown (formerly attributed to George Gower). Public domain.',
   '{"choices": ["Marie Stuart", "Catherine de Médicis", "Élisabeth Ire", "Isabelle la Catholique"], "clue": "Des rangs de perles, et une main sur le globe.", "text": "Peint après la défaite de l’Invincible Armada espagnole en 1588. Les perles symbolisaient la pureté, et la main sur le globe, la puissance qu’elle voulait montrer au monde."}'::jsonb),
  (13, 'who', array['https://modtokapp.com/images/mystery/3b452e72bf74f5.jpg', 'https://modtokapp.com/images/mystery/48b7d1e3ff2aa4.jpg', 'https://modtokapp.com/images/mystery/9310ba3e85ad68.jpg'],
   'One hand tucked into the waistcoat.',
   array['George Washington', 'Duke of Wellington', 'Simón Bolívar', 'Napoleon Bonaparte'], 3,
   'He usually wore a simple colonel’s uniform, so he stood out among his richly dressed officers. The hand in the waistcoat was already a classic portrait pose; he made it famous.',
   'https://en.wikipedia.org/wiki/The_Emperor_Napoleon_in_His_Study_at_the_Tuileries', 'https://modtokapp.com/images/mystery/1760e4d8d28542.jpg',
   'Jacques-Louis David, 1812. National Gallery of Art, Washington. Public domain.',
   '{"choices": ["George Washington", "Duc de Wellington", "Simón Bolívar", "Napoléon Bonaparte"], "clue": "Une main glissée dans le gilet.", "text": "Il portait le plus souvent un simple uniforme de colonel, ce qui le distinguait de ses officiers très parés. La main dans le gilet était déjà une pose classique ; il l’a rendue célèbre."}'::jsonb),
  (14, 'who', array['https://modtokapp.com/images/mystery/d59d6ceda1cd2e.jpg', 'https://modtokapp.com/images/mystery/bc73685e3f4864.jpg', 'https://modtokapp.com/images/mystery/dc8728636e3b70.jpg'],
   'Red velvet, diamonds and a blue sash, painted in 1856.',
   array['Queen Victoria', 'Empress Sisi of Austria', 'Empress Eugénie of France', 'Florence Nightingale'], 0,
   'We remember her in black, which she wore for forty years after Prince Albert died in 1861. Before that she loved colour, and her white wedding dress of 1840 helped make white the bridal colour.',
   'https://en.wikipedia.org/wiki/Queen_Victoria', 'https://modtokapp.com/images/mystery/1e1e67439448dd.jpg',
   'Franz Xaver Winterhalter, 1856. Public domain.',
   '{"choices": ["La reine Victoria", "L’impératrice Sissi", "L’impératrice Eugénie", "Florence Nightingale"], "clue": "Velours rouge, diamants et ruban bleu, peints en 1856.", "text": "On se souvient d’elle en noir, qu’elle a porté pendant quarante ans après la mort du prince Albert en 1861. Avant cela, elle aimait la couleur, et sa robe de mariée blanche de 1840 a contribué à imposer le blanc."}'::jsonb)
),
missing as (
  select m.*, row_number() over (order by m.n) as place
  from mysteries m
  where not exists (select 1 from public.daily_looks d where d.image_urls = m.image_urls)
),
free_days as (
  select day::date as day, row_number() over (order by day) as place
  from generate_series(public.daily_look_today(), public.daily_look_today() + 400, interval '1 day') day
  where not exists (select 1 from public.daily_looks d where d.play_date = day::date)
)
insert into public.daily_looks (
  play_date, kind, image_urls, clue, choices, answer_index, reveal_text, reveal_link,
  reveal_image_url, credit, fr, photo_rights_confirmed)
select f.day, m.kind, m.image_urls, m.clue, m.choices, m.answer_index, m.reveal_text, m.reveal_link,
       m.reveal_image_url, m.credit, m.fr, true
from missing m join free_days f using (place);

select play_date, kind, choices[answer_index + 1] as answer from public.daily_looks
where play_date >= public.daily_look_today() order by play_date;
