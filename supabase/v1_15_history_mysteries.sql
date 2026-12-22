-- ============================================================
-- ModTok: the first Mod Mysteries from history (famous people and the evolution of fashion)
-- Run once in Supabase > SQL Editor, AFTER v1_14_guess_who_wore_this.sql and after the web
-- page is published (the pictures are on modtokapp.com).
--
-- They fill the next days without a mystery, starting today, one a day. Outfits you already
-- planned keep their day. Running it again adds nothing twice.
-- Pictures: public domain or CC0, with sources in the website's images/mystery/SOURCES.md.
-- ============================================================
with mysteries (n, kind, image_urls, clue, choices, answer_index, reveal_text, reveal_link, reveal_image_url, credit, fr) as (
  values
  (0, 'who', array['https://modtokapp.com/images/mystery/0a31331db5c6c3.jpg', 'https://modtokapp.com/images/mystery/7cd10040b0e262.jpg', 'https://modtokapp.com/images/mystery/cd502643d1bda9.jpg'],
   'Slashed sleeves, a jewelled doublet and very wide shoulders.',
   array['Francis I of France', 'William Shakespeare', 'Henry VIII', 'Ivan the Terrible'], 2,
   'King of England from 1509 to 1547, he dressed to look as wide and powerful as possible. The cuts in the sleeves, called slashing, let the white shirt puff through.',
   'https://en.wikipedia.org/wiki/Portrait_of_Henry_VIII', 'https://modtokapp.com/images/mystery/6d5d840c29b7f5.jpg',
   'Workshop of Hans Holbein the Younger, about 1540–47. Public domain.',
   '{"choices": ["François Ier", "William Shakespeare", "Henri VIII", "Ivan le Terrible"], "clue": "Manches à crevés, pourpoint couvert de bijoux et épaules très larges.", "text": "Roi d’Angleterre de 1509 à 1547, il s’habillait pour paraître le plus large et le plus puissant possible. Les fentes des manches, les crevés, laissaient bouffer la chemise blanche."}'::jsonb),
  (1, 'who', array['https://modtokapp.com/images/mystery/832054319e3fa2.jpg', 'https://modtokapp.com/images/mystery/3af7e9eff9c7fe.jpg', 'https://modtokapp.com/images/mystery/48ca78740a79bb.jpg'],
   'Blue-grey silk, lace and a striped bow, painted in 1783.',
   array['Marie Antoinette', 'Catherine the Great', 'Madame de Pompadour', 'Jane Austen'], 0,
   'This portrait replaced one that shocked Paris a few weeks earlier: the queen of France had posed in a simple white muslin dress. For the second version she wore French silk.',
   'https://en.wikipedia.org/wiki/Marie_Antoinette_with_a_Rose', 'https://modtokapp.com/images/mystery/d6a5bec90327fa.jpg',
   'Élisabeth Louise Vigée Le Brun, Marie Antoinette with a Rose, 1783. Public domain.',
   '{"choices": ["Marie-Antoinette", "Catherine II de Russie", "Madame de Pompadour", "Jane Austen"], "clue": "Soie gris-bleu, dentelle et nœud rayé, peints en 1783.", "text": "Ce portrait en a remplacé un autre qui avait choqué Paris peu avant : la reine y posait dans une simple robe de mousseline blanche. Pour la seconde version, elle porte de la soie française."}'::jsonb),
  (2, 'who', array['https://modtokapp.com/images/mystery/d6b99754d79c64.jpg', 'https://modtokapp.com/images/mystery/352a31b61ed6e1.jpg', 'https://modtokapp.com/images/mystery/956ee48b970ed7.jpg'],
   'A velvet jacket, knee breeches and a book, New York, 1882.',
   array['Charles Dickens', 'Mark Twain', 'Vincent van Gogh', 'Oscar Wilde'], 3,
   'The Irish writer wore velvet and silk stockings on his lecture tour of North America, when most men wore dark suits. People came as much to see his clothes as to hear him.',
   'https://en.wikipedia.org/wiki/Oscar_Wilde', 'https://modtokapp.com/images/mystery/0331fee2552ebc.jpg',
   'Napoleon Sarony, 1882. The Metropolitan Museum of Art. Public domain.',
   '{"choices": ["Charles Dickens", "Mark Twain", "Vincent van Gogh", "Oscar Wilde"], "clue": "Veste de velours, culotte courte et un livre, New York, 1882.", "text": "L’écrivain irlandais portait velours et bas de soie pendant sa tournée de conférences en Amérique du Nord, alors que la plupart des hommes étaient en costume sombre. On venait autant voir ses vêtements que l’écouter."}'::jsonb),
  (3, 'who', array['https://modtokapp.com/images/mystery/91066e326245eb.jpg', 'https://modtokapp.com/images/mystery/42fe41a6c5e663.jpg', 'https://modtokapp.com/images/mystery/e847b16a0e1249.jpg'],
   'Look at the heels.',
   array['Peter the Great', 'Louis XIV', 'Johann Sebastian Bach', 'Charles II of England'], 1,
   'The Sun King loved heels, and red ones became the mark of nobles in favour at his court in Versailles. Three centuries later, red soles still mean luxury.',
   'https://en.wikipedia.org/wiki/Louis_XIV', 'https://modtokapp.com/images/mystery/e79d9c8250822c.jpg',
   'Hyacinthe Rigaud and workshop, after 1701. Public domain.',
   '{"choices": ["Pierre le Grand", "Louis XIV", "Jean-Sébastien Bach", "Charles II d’Angleterre"], "clue": "Regardez les talons.", "text": "Le Roi-Soleil adorait les talons, et le talon rouge est devenu la marque des nobles en faveur à sa cour de Versailles. Trois siècles plus tard, la semelle rouge évoque toujours le luxe."}'::jsonb),
  (4, 'when', array['https://modtokapp.com/images/mystery/98abfeb4709515.jpg', 'https://modtokapp.com/images/mystery/6ae9ff91fb047a.jpg', 'https://modtokapp.com/images/mystery/139174ef2ba7c5.jpg'],
   'Green silk, beads, and no waist at all.',
   array['1890s', '1950s', '1920s', '1970s'], 2,
   'A dress from 1925–26 by Callot Soeurs, a Paris fashion house run by sisters. The loose, straight shape left the corset look behind.',
   'https://en.wikipedia.org/wiki/Callot_Soeurs', 'https://modtokapp.com/images/mystery/4911841842ee99.jpg',
   'Callot Soeurs, 1925–26. The Metropolitan Museum of Art. Public domain (CC0).',
   '{"choices": ["Années 1890", "Années 1950", "Années 1920", "Années 1970"], "clue": "Soie verte, perles, et aucune taille marquée.", "text": "Une robe de 1925-1926 signée Callot Sœurs, une maison de couture parisienne dirigée par des sœurs. Sa coupe droite et ample tournait le dos à la silhouette corsetée."}'::jsonb),
  (5, 'who', array['https://modtokapp.com/images/mystery/e60805cb03f03b.jpg', 'https://modtokapp.com/images/mystery/90f633c3219a2a.jpg', 'https://modtokapp.com/images/mystery/bfabfe6b130198.jpg'],
   'Ropes of pearls, and a hand on the globe.',
   array['Mary, Queen of Scots', 'Catherine de’ Medici', 'Isabella of Castile', 'Elizabeth I'], 3,
   'Painted after England defeated the Spanish Armada in 1588. The pearls stood for purity, and the hand on the globe for the power she wanted the world to see.',
   'https://en.wikipedia.org/wiki/Armada_Portrait', 'https://modtokapp.com/images/mystery/8a03ab1e8e26ea.jpg',
   'The Armada Portrait, about 1588, artist unknown (formerly attributed to George Gower). Public domain.',
   '{"choices": ["Marie Stuart", "Catherine de Médicis", "Isabelle la Catholique", "Élisabeth Ire"], "clue": "Des rangs de perles, et une main sur le globe.", "text": "Peint après la défaite de l’Invincible Armada espagnole en 1588. Les perles symbolisaient la pureté, et la main sur le globe, la puissance qu’elle voulait montrer au monde."}'::jsonb),
  (6, 'who', array['https://modtokapp.com/images/mystery/3b452e72bf74f5.jpg', 'https://modtokapp.com/images/mystery/48b7d1e3ff2aa4.jpg', 'https://modtokapp.com/images/mystery/9310ba3e85ad68.jpg'],
   'One hand tucked into the waistcoat.',
   array['Napoleon Bonaparte', 'George Washington', 'Duke of Wellington', 'Simón Bolívar'], 0,
   'He usually wore a simple colonel’s uniform, so he stood out among his richly dressed officers. The hand in the waistcoat was already a classic portrait pose; he made it famous.',
   'https://en.wikipedia.org/wiki/The_Emperor_Napoleon_in_His_Study_at_the_Tuileries', 'https://modtokapp.com/images/mystery/1760e4d8d28542.jpg',
   'Jacques-Louis David, 1812. National Gallery of Art, Washington. Public domain.',
   '{"choices": ["Napoléon Bonaparte", "George Washington", "Duc de Wellington", "Simón Bolívar"], "clue": "Une main glissée dans le gilet.", "text": "Il portait le plus souvent un simple uniforme de colonel, ce qui le distinguait de ses officiers très parés. La main dans le gilet était déjà une pose classique ; il l’a rendue célèbre."}'::jsonb),
  (7, 'who', array['https://modtokapp.com/images/mystery/d59d6ceda1cd2e.jpg', 'https://modtokapp.com/images/mystery/bc73685e3f4864.jpg', 'https://modtokapp.com/images/mystery/dc8728636e3b70.jpg'],
   'Red velvet, diamonds and a blue sash, painted in 1856.',
   array['Empress Sisi of Austria', 'Queen Victoria', 'Empress Eugénie of France', 'Florence Nightingale'], 1,
   'We remember her in black, which she wore for forty years after Prince Albert died in 1861. Before that she loved colour, and her white wedding dress of 1840 helped make white the bridal colour.',
   'https://en.wikipedia.org/wiki/Queen_Victoria', 'https://modtokapp.com/images/mystery/1e1e67439448dd.jpg',
   'Franz Xaver Winterhalter, 1856. Public domain.',
   '{"choices": ["L’impératrice Sissi", "La reine Victoria", "L’impératrice Eugénie", "Florence Nightingale"], "clue": "Velours rouge, diamants et ruban bleu, peints en 1856.", "text": "On se souvient d’elle en noir, qu’elle a porté pendant quarante ans après la mort du prince Albert en 1861. Avant cela, elle aimait la couleur, et sa robe de mariée blanche de 1840 a contribué à imposer le blanc."}'::jsonb)
),
missing as (
  select m.*, row_number() over (order by m.n) as place
  from mysteries m
  where not exists (select 1 from public.daily_looks d where d.reveal_image_url = m.reveal_image_url)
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
