// Cloudflare Workers AI free-plan artwork generation. No paid-plan fallback.
// Credentials enter only via stdin; prompts and original artwork stay local.
import {mkdir,readFile,writeFile,rename,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const MODEL='@cf/black-forest-labs/flux-2-klein-4b';
const W=1024,H=1792;
const THEMES=[
 ['Birthday',['Happy','Birthday'],'May your day sparkle with joy and beautiful memories.','a luxurious ivory birthday cake with blush peonies, gold candles and crystal tableware','a black and gold celebration with champagne-colored balloons, satin ribbons and elegant cake','a lavender and rose gold cake display with orchids and delicate fairy lights'],
 ['Love',['All My','Love'],'You make every ordinary moment extraordinary.','velvet red roses with warm candles and golden satin ribbon','blush garden roses and pearls with pink champagne tones','white roses in a moonlit setting with silver crystal lanterns'],
 ['Thank You',['Thank','You'],'Your kindness made my world a little brighter.','cream hydrangeas wrapped with a champagne silk bow on warm stone','sunflowers with amber glass and warm afternoon light','pink tulips on a pale silk table with a gold ribbon'],
 ['Anniversary',['Happy','Anniversary'],'Here’s to more beautiful memories together.','two sparkling crystal glasses with white roses and soft gold lighting','a romantic arrangement of orchids and golden rings on ivory silk','luxurious ruby roses and two candles on dark polished wood'],
 ['Good Morning',['Good','Morning'],'May today bring you warmth, peace and little moments of happiness.','a vintage teacup with a fresh bouquet and beautiful warm sunrise','a sunlit elegant breakfast table with coffee and pink roses','a peaceful garden terrace with porcelain coffee and golden morning light'],
 ['Congratulations',['Congratulations'],'You deserve every wonderful thing coming your way.','elegant gold balloons and ivory flowers with falling golden confetti','a refined crystal award display with champagne-colored ribbon','a vibrant peony centerpiece with sparkling gold celebratory decor'],
 ['Get Well Soon',['Get Well','Soon'],'Sending warmth, strength and brighter days ahead.','pastel garden flowers and soft warm sunlight on an elegant table','white daisies and lavender with a warm cup of tea','gentle pink roses and delicate cream linen in a cozy room'],
 ['Friendship',['For a','Dear Friend'],'Life is more beautiful with a friend like you.','two porcelain teacups and a bouquet of colorful garden flowers','warm blush roses with two beautifully wrapped gifts','a floral picnic still life with sunlit soft linen and wildflowers'],
 ['Christmas',['Merry','Christmas'],'May your holidays be filled with love, warmth and wonder.','a magnificent gold-decorated Christmas tree, cozy fireplace, snow beyond the tall window and elegant presents','a luxury candlelit Christmas table with fir branches and champagne ornaments','a snowy Christmas chalet interior with velvet red decorations and glowing lanterns'],
 ['New Year',['Happy','New Year'],'May the coming year bring happiness, peace and beautiful new beginnings.','golden fireworks through a floor-to-ceiling window, sparkling crystal flutes and elegant black marble','golden party decorations, mirror-like crystal, shimmering confetti and cinematic midnight fireworks','luxury gold and ivory New Year still life with a clock, sparkling fairy lights and satin ribbons'],
 ['Valentine',['Happy','Valentine’s Day'],'You are my favorite part of every day.','deep red roses, heart-shaped luxury chocolate box and candlelight','pink peonies, rose petals on cream silk and golden jewelry','luxurious burgundy floral display with crystal lights and satin hearts'],
 ['Easter',['Happy','Easter'],'May this season bring new hope, joy and beautiful beginnings.','an elegant spring floral arrangement with pastel decorative eggs and natural sunlight','a luxury Easter table with cream tulips and gold painted eggs','fresh spring daffodils with soft blue porcelain and delicate ribbons']
];
const COLORS=['golden amber and ivory','rose gold and blush','deep burgundy and champagne','soft warm cream and bronze','emerald and golden light','midnight blue and silver'];
// Original, detailed New Year scenes; distinct subject, palette and location.
const NEW_YEAR_SCENES=[
 ['Midnight Riverside','gold and crimson','an intimate riverside terrace with glowing vintage street lanterns, elegant red velvet seating, champagne flutes, evergreen garlands and tiny golden lights, distant illuminated city skyline, extravagant golden fireworks reflected in the river, wet cobblestone reflections','right'],
 ['Winter Palace','ivory, deep sapphire and antique gold','an ornate palace ballroom with towering arched windows onto a snowy city and midnight fireworks, crystal chandeliers, gilded mirrors, white roses, tall candles and lavish ribbons, sparkling reflections on polished marble','center'],
 ['Paris at Midnight','burgundy, peach and warm brass','a cozy Parisian balcony with a romantic festive table, red roses, crystal glasses, antique lanterns, glowing city rooftops below, golden fireworks against velvet blue sky, snow-dusted railings and luminous bokeh','left'],
 ['Golden Celebration','black, champagne and copper','a glamorous Art Deco celebration with a grand gilded clock near midnight, opulent candlelight, crystal flutes, abundant gold ornaments, flowing satin ribbons and confetti, spectacular fireworks through elaborate glass doors','center'],
 ['Snowy Chalet','pine green, amber and silver','an inviting alpine lodge deck with rich wool throws, snow-covered fir trees, candles in lanterns, festive wreaths, scattered golden ornaments, cozy fireplace glow and fireworks over snowy mountains','right'],
 ['Rose Gold Night','blush pink, ivory and rose gold','a romantic rooftop decorated with abundant pink roses and shimmering garlands, elegant pastry display and glassware, glowing fairy lights and confetti, pink and golden fireworks over a dazzling city skyline','left'],
 ['Venetian Lights','royal purple, bronze and jewel tones','a lavish Venetian canal-side celebration, ornate balconies with lanterns, red velvet and gold decor, rich bouquets, glistening water reflecting fireworks and illuminated historic architecture','right'],
 ['Crystal Winter','ice blue, pearl and brilliant silver','a magical snowy garden with crystal-like branches, twinkling lanterns, silver ornaments, luminous arched windows of a grand mansion, sparkling champagne table and silver-gold fireworks in the distance','center'],
 ['Velvet Midnight','emerald, burgundy and gold','an elegant vintage library with ornate fireplace, candlelit mantle, overflowing flowers, magnificent golden clock, velvet curtains, decorative glasses and a large window framing midnight fireworks','left'],
 ['Grand Hotel Gala','gold, ivory and midnight navy','a richly decorated vintage hotel entrance, grand stairs and brass lanterns, ornamental garlands, velvet seating and beautiful wrapped gifts, with snow and fireworks outside through towering doors','right'],
 ['City of Stars','black, ruby and warm gold','a dazzling rooftop overlooking a lively illuminated skyline, sparkling confetti, red velvet chairs, lanterns, gold star ornaments and candlelit crystal table, dramatic fireworks exploding across the sky','left'],
 ['Frosted Garden Party','forest green, cream and pink champagne','a luxurious conservatory with strings of lights, roses, gold-rimmed glassware, hundreds of candlelight reflections, frost on windowpanes, beautiful fireworks over a snow-covered garden','center'],
 ['Candlelit Harbor','copper, teal and warm gold','a candlelit festive harbor promenade, elegant evergreen garlands, brass lanterns, richly decorated tables and opulent winter florals, fireworks mirrored in rippling water and warmly illuminated boats','right'],
 ['Opera Night','plum, scarlet and antique gold','a sumptuous historic opera house foyer with dramatic velvet drapery, baroque chandeliers, gold leaf balconies, theatrical flower arrangements and brilliant fireworks visible through a wide arched window','left'],
 ['Diamond Skyline','silver, indigo and champagne','a luxurious penthouse celebration with tiered crystal candle holders, sparkling curtains, elegant metallic balloons, satin ribbons and a brilliant panoramic skyline glowing with fireworks','center'],
 ['Golden Courtyard','warm ochre, evergreen and bronze','a beautifully illuminated historic courtyard with festive fountains, arched stone walkways, lanterns, fresh winter garlands and a champagne table, shimmering golden fireworks overhead','right'],
 ['Midnight Masquerade','black, deep purple and gold','an opulent masquerade ball still life with an ornate gold mask on red velvet, roses, crystal glasses, flickering candles, jewel-toned decorations and fireworks beyond a grand balcony','left'],
 ['Starlit Orchard','warm gold, frosted rose and pine','a winter orchard celebration with hundreds of fairy lights on snowy trees, velvet seating, glowing lanterns, delicately decorated tables, golden fireworks visible between tall branches','center'],
 ['Seaside Countdown','teal, amber and cream','an elegant festive seaside terrace with linen curtains, candles, flowing ribbons, crystal glasses, fragrant flowers, golden fireworks reflected in the dark ocean and warmly lit shoreline','right'],
 ['Scarlet Midnight','rich ruby, ebony and copper','a luxurious candlelit celebration with a dramatic red rose centerpiece, gilded clock, tall antique windows, deep black velvet, gold confetti and exuberant red and golden fireworks','left'],
 ['Moonlit Castle','midnight blue, gold and ivory','a romantic castle terrace above a snowy river valley with glowing torches, fur-lined seats, lush winter greenery, elegant crystal table decor and radiant fireworks beyond the towers','center'],
 ['Winter Market Magic','cranberry, amber and warm ivory','a richly decorated cobblestone winter market after dark, wooden booths sparkling with golden lights, ribbons, evergreen boughs, elaborate festive lanterns, snow and bright fireworks above historic buildings','right'],
 ['Champagne Garden','rose gold, sage and champagne','an elegant candlelit glass pavilion with cascading jasmine and roses, crystal glasses, golden ornaments, flowing curtains and a rich view of fireworks reflecting in a garden pond','left'],
 ['Midnight Train','deep emerald, burgundy and polished brass','a glamorous vintage train dining carriage with velvet booths, brass lamp shades, lush flowers, crystal glassware and festive ribbons, spectacular New Year fireworks outside snowy panoramic windows','center']
];
const NEW_YEAR_MESSAGES=[
 'May the new year fill your life with happiness, love and unforgettable moments.',
 'Here is to new beginnings, beautiful memories and endless reasons to celebrate.',
 'Wishing you a year filled with joy, warmth and wonderful surprises.',
 'May every moment of the coming year sparkle with happiness and hope.'
];
// Rotate full editorial art directions, not just the color of a fixed template.
export const DESIGN_PROFILES=[
  ['gala','center','lower centre','an illuminated skyline and festive foreground framing the typography'],
  ['editorial','left','upper left','an asymmetrical composition with the principal subject on the right'],
  ['deco','center','middle','symmetrical Art Deco-inspired architecture and golden details framing the centre'],
  ['nocturne','right','middle right','a dramatic scenic subject on the left and a subtle atmospheric pocket on the right'],
  ['poetry','left','lower left','a lush detailed foreground and a natural shadow pocket at the lower left'],
  ['poster','center','upper centre','dramatic perspective with rich festive details framing a large headline'],
  ['letterpress','right','upper right','an elegant diagonal arrangement with the main subject lower left'],
  ['cinema','center','lower centre','a sweeping cinematic view with atmosphere behind a lower headline'],
  ['couture','left','middle left','a magazine-style composition with decorative highlights on the right'],
  ['invitation','center','middle','a richly decorated invitation-like composition with an open central pocket'],
  ['modern','right','lower right','a contemporary editorial composition with prominent detail above and to the left'],
  ['starlight','center','upper centre','a radiant festive scene with an atmospheric softly lit sky']
];
function artDirection(n,slot){
  const [design_profile,text_layout,position,composition]=DESIGN_PROFILES[((n*2+slot)%DESIGN_PROFILES.length+DESIGN_PROFILES.length)%DESIGN_PROFILES.length];
  return {design_profile,text_layout,position,composition};
}
// One standard greeting and one visual mini-story, within the same daily image quota.
export function cinematicDirection(entry,day,slot,n){
  if(slot!==2||day<'2026-12-25')return entry;
  const options={
    'New Year':[['countdown','Midnight Countdown','a dramatic night-time celebration with a clearly visible dark sky or sparkling atmospheric upper background'],['firework','Festival of Light','a magical nighttime vista with open space for animated fireworks and sparkling reflections']],
    'Birthday':[['gift','Magic Gift','an elegant wrapped present with a ribbon prominently placed near the lower centre, cake and festive details around it']],
    'Love':[['heart','Written in the Stars','a romantic scene with roses framing a softly lit open central area']],
    'Anniversary':[['heart','Written in the Stars','a romantic candlelit scene with a softly lit open central area']],
    'Valentine':[['heart','Written in the Stars','a romantic scene with roses framing a softly lit open central area']],
    'Christmas':[['snow','Winter Magic','a glowing Christmas tree and cozy winter evening with visible atmosphere for drifting snow']],
    'Good Morning':[['dawn','First Light','a warm sunrise in the distance with illuminated objects in the foreground']],
    'Thank You':[['petals','Bloom of Gratitude','a lavish floral arrangement with space around the flowers for drifting petals']],
    'Get Well Soon':[['petals','Gentle Wishes','a lavish floral arrangement with space around the flowers for drifting petals']],
    'Friendship':[['gift','Little Surprise','a beautifully wrapped gift near the lower centre with floral details and warm surroundings']],
    'Congratulations':[['firework','Celebrate in Light','an elegant festive scene with an open atmospheric space for golden confetti and sparks']],
    'Easter':[['petals','Spring Awakening','a lavish spring floral arrangement with space for drifting petals']]
  };
  const choices=options[entry.category]||options['Thank You'];
  const [mode,concept,scene]=choices[((n%choices.length)+choices.length)%choices.length];
  return {...entry,cinematic:mode,title:entry.title+' – '+concept,
    keywords:[...entry.keywords,'cinematic card'],
    prompt:entry.prompt+' Cinematic mini-story visual direction: '+scene+'. Keep the previous typography placement and do not render any text.'};
}
function newYearRecipe(day,slot,year,month,n){
  const [concept,palette,scene,layout]=NEW_YEAR_SCENES[((n*2+slot)%NEW_YEAR_SCENES.length+NEW_YEAR_SCENES.length)%NEW_YEAR_SCENES.length];
  const target=month===12?year+1:year;
  const variants=[['Happy','New Year',String(target)],['Cheers to',String(target)],['Welcome',String(target)],['Happy New Year',String(target)]];
  const motion_style=6+((n*2+slot)%4+4)%4;
  const {design_profile,text_layout,position,composition}=artDirection(n,slot);
  const prompt=`Vertical 9:16 luxurious festive New Year greeting card BACKGROUND, original cinematic editorial photograph, ${scene}. Color palette: ${palette}. Art direction: ${composition}. Highly detailed immersive composition from foreground to horizon, abundant festive decorations, layered depth, richly textured fabrics, sparkling reflective surfaces, atmospheric warm lights, rich natural contrast, dramatic festive atmosphere and visible fireworks; elegant and full of life, sophisticated not cartoonish. Integrate an unobtrusive darker, lower-contrast ${position} area naturally into the scene for readable typography, preserve surrounding architectural and decorative details; no empty black band, no plain bottom, no flat gradient background. High-end professional photography. NO letters, NO words, NO numerals, NO typography, NO logos, NO watermark, NO people.`;
  return {id:`cloud-${day}-${slot}-new-year`,title:`New Year ${target} – ${concept}`,headline:variants[((n+slot)%4+4)%4],message:NEW_YEAR_MESSAGES[((n*2+slot)%4+4)%4],category:'New Year',keywords:['new year '+target,'happy new year','animated greeting','luxury celebration','MP4','GIF'],price_usd:1.49,motion_style,visual_style:'rich-new-year',design_profile,text_layout,prompt,seed:parseInt(digest(day+'|'+slot).slice(0,7),16)};
}
const digest=b=>createHash('sha256').update(b).digest('hex');
const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
// V3: independent hero-led art direction. The second product includes a real offline
// interactive/personalizable HTML card, not an animation labelled interactive.
const STORIES=[
 ['gift','Birthday',['Happy','Birthday'],'May your dreams come true!','Magic Birthday Surprise','an exquisite magical fantasy still life, luminous open sapphire and gold gift box on a velvet table, dramatic golden light rising from inside, delicate luminous orange and blue butterflies, lush flowers floating upward, celestial teal and violet background, rich dimensional magical realism','gala',7],
 ['letter','Love',['With All','My Love'],'You make every moment extraordinary.','A Secret Love Letter','an antique ivory love letter and red wax seal, ornate quill, scarlet roses, dripping candles and antique gold jewelry on dark garnet velvet, overhead composition, intimate luxurious romantic painting with realistic textures','poetry',3],
 ['garden','Thank You',['Thank','You'],'Your kindness made my world a little brighter.','Enchanted Garden','a magical flower garden under a carved stone arch, abundant pink and peach roses, floating butterflies, sunbeams through mist, luminous winding pathway, fantasy storybook art with cinematic depth and lush layered details','modern',4],
 ['heart','Anniversary',['Happy','Anniversary'],'Here’s to more beautiful memories together.','Written in the Stars','deep teal midnight sky above a quiet lake and mountains, intricate golden stars forming the outline of a large radiant heart, subtle reflections and two distant silhouettes, mystical celestial fine art, not a photo of a dining room','cinema',2],
 ['globe','Winter Wishes',['Warm Winter','Wishes'],'May little moments bring you warmth and joy.','Snow Globe Magic','a single large crystal snow globe containing a miniature snow-covered village, golden illuminated cottages and fir trees, magical snow, out-of-focus cold midnight blue lights, exquisite collectible glass sculpture centered prominently','gala',0],
 ['garden','Birthday',['Happy','Birthday'],'May your day bloom with beautiful surprises.','Butterfly Wishes','a magical botanical garden overflowing with vivid peonies, orchids, glowing butterflies and luminous floating petals, a grand fantasy arch with sunlit depth, warm peach and jewel tones, fine art illustration','poetry',4],
 ['gift','Congratulations',['Congratulations'],'You deserve every wonderful thing coming your way.','A Golden Surprise','an opulent champagne gold open gift box with satin ribbons, luminous star shapes and confetti rising from inside, dark emerald velvet, detailed luxury product art and magical golden illumination','modern',7]
];
function storyRecipe(day,slot,year,month,date,n){
  const cycle=n-Math.floor(Date.UTC(2026,11,27)/86400000);
  const pick=i=>STORIES[((i%STORIES.length)+STORIES.length)%STORIES.length];
  const seasonal=(month===12&&date>=27)||(month===1&&date<=5);
  const special=slot===1&&seasonal;
  let [mode,category,headline,message,concept,scene,design_profile,motion_style]=pick(cycle+ (slot===1?3:0));
  if(special){
    const target=month===12?year+1:year;
    const variants=[
      ['clock','Midnight Countdown','a deep midnight navy celestial backdrop with luminous gold, magenta and turquoise fireworks around the upper sides, tiny gold stars, sophisticated dark velvet atmosphere, leave a large uncluttered central upper area for the ornate clock that will be drawn in animation'],
      ['globe','New Year Snow Globe','a giant crystal snow globe with a tiny illuminated winter village, evergreen trees, gold fairy lights and magical sparkling snow inside, deep sapphire velvet backdrop, a luxurious collectible sculpture'],
      ['clock','Celestial Midnight','a deep emerald and indigo night sky with gold fireworks, intricate scattered constellations, luminous mist and jewel-toned accents, leave a large uncluttered upper central area for a clock to be drawn later']
    ];
    [mode,concept,scene]=variants[cycle%variants.length<0?(cycle%variants.length+variants.length):cycle%variants.length];
    category='New Year';headline=['Happy New Year',String(target)];message='May the new year bring happiness, love and beautiful new beginnings.';design_profile='gala';motion_style=6;
  }
  if(slot===1&&!special&&((month===1&&date>=20)||(month===2&&date<=14))){
    [mode,category,headline,message,concept,scene,design_profile,motion_style]=pick(cycle%2===0?1:3);
    category='Valentine';headline=['Happy','Valentine’s Day'];message='You are my favorite part of every day.';
  }
  if(slot===1&&month===12&&date<=25){
    [mode,category,headline,message,concept,scene,design_profile,motion_style]=pick(4);
    category='Christmas';headline=['Merry','Christmas'];message='May your holidays be filled with love, warmth and wonder.';
  }
  // On the next daily run, evaluate the new magic-gift concept rather than repeat the rejected layered box.
  if(day==='2026-12-28'&&slot===2){
    [mode,category,headline,message,concept,scene,design_profile,motion_style]=pick(0);
    concept='Stardust Birthday';
  }
  const personalized=slot===2;
  const experience=personalized?(cycle%2===0?'interactive':'personalizable'):'cinematic';
  // The narrative subject takes priority over the old generic editorial scene.
  let prompt=`Vertical 9:16 original premium magical greeting artwork. ${scene}. Strong central visual storytelling, rich jewel colors, cinematic lighting, tangible detail, artful composition. Keep lower quarter relatively dark but textured for readable greeting text. Fill the frame with atmosphere and details, no empty black band. NOT a restaurant, NOT a city promenade, NOT a generic luxury interior. No text, no letters, no typography, no logo, no watermark. ${mode==='clock'?'Do not draw a clock or numerals; the clock is composited separately.':''}`;
  // One landscape generation produces three consecutive portrait story frames.
  // Total pixels and number of AI requests per day are unchanged.
  const beats={
    clock:['a large ornate gold pocket watch on dark blue velvet, surrounded by unlit festive ornaments, quiet anticipation','the same pocket watch glowing gold, its hands nearly at midnight, magical sparks and first fireworks in the background','the same watch at midnight, spectacular jewel-colored fireworks and radiant golden confetti fill the scene'],
    globe:['a large crystal snow globe with a dark quiet miniature village inside','the same village begins to glow, snow swirls inside the globe, gold lights flicker on','the miniature village is fully illuminated, magical snow and stars shimmer around the globe'],
    gift:['an exquisitely wrapped sapphire and gold gift box completely closed, faint light at its seam','the same lid rises slightly, brilliant warm light and a few magical butterflies escape from the gap','the same gift wide open, luminous butterflies burst upward, glowing flowers and stardust surround it'],
    letter:['an ivory envelope sealed with red wax on luxurious burgundy velvet, candlelight, rose petals','the same wax seal breaks and an ivory letter begins sliding out of the opened envelope','the letter is fully revealed on velvet, radiant golden light, roses and magical hearts around it'],
    garden:['a closed rose-covered garden gate at twilight, only a hint of warm light beyond','the same gate opens to reveal a beautiful blooming garden, a few butterflies appear','the open gate frames a lush enchanted flower garden, luminous butterflies fly toward the viewer'],
    heart:['a dark blue star-filled sky over a quiet lake, isolated scattered golden stars','golden stars begin connecting into the outline of a heart, gentle light reflects in the water','a complete radiant heart constellation glows over the lake, golden stars and soft light surround it']
  };
  // A matched photographic lid/body scene is composited locally;
  // the art request creates only the unique atmospheric environment.
  const gift=mode==='gift';
  const giftVariant=((cycle%5)+5)%5;
  if(gift){
    const settings=[
      'midnight sapphire velvet atmosphere, pools of golden candle bokeh and tiny blue stars',
      'deep midnight teal textured studio with warm gold candles, luminous gold dust and soft bokeh',
      'warm blush rose and dark mulberry silk atmosphere, tiny rose-gold fairy lights and petals at the far edges',
      'deep violet and silver jewel-like out-of-focus lights, elegant obsidian studio with glimmering silver flecks',
      'emerald forest-green velvet atmosphere with small amber lights and delicate golden foliage at far edges'
    ];
    prompt=`Original luxury cinematic portrait 9:16 photographic greeting background, ${settings[giftVariant]}. A richly textured dark center, soft atmospheric detail around the far edges. Upper half uncluttered and dark enough for shiny typography, no bright center or central prop. Lower half softly dark transitioning toward polished stone with warm reflections. The matched gift and its opening motion will be composited separately. Completely EMPTY of gift boxes, lids, ribbons, bows, people, typography, text, watermark, large light beams or fountains. Photorealistic high-end studio photography, no cartoon.`;
    design_profile=['gala','cinema','poetry','modern','gala'][giftVariant];
  }else if(!personalized){
    const [a,b,c]=beats[mode]||beats.gift;
    prompt=`LANDSCAPE 7:4 original luxury cinematic storyboard, exactly THREE equal-width vertical panels side-by-side, no gaps or dividers. Three sequential shots of the SAME magical scene, identical main object and camera position. LEFT PANEL: ${a}. MIDDLE PANEL: ${b}. RIGHT PANEL: ${c}. Rich magical fine-art realism, jewel tones, ornate textures, cinematic lighting, visual change in each panel. Keep lower quarter naturally darker and uncluttered for greeting added later. Straight vertical panel edges exactly at one third and two thirds. NO text, watermark, branding, labels or people. No empty black band.`;
  }
  return {id:`cloud-${day}-${slot}-${slug(category)}`,title:`${category==='New Year'?category+' '+headline[1]:category} – ${concept}${personalized?' | Interactive Card':''}`,headline,message,category,keywords:[category.toLowerCase(),personalized?'interactive card':'cinematic card','digital greeting','animated card','GIF'],price_usd:1.49,motion_style,visual_style:gift?'gift-opening-v6':personalized?'story-realistic-v4':'story-v3',design_profile,text_layout:design_profile==='poetry'?'left':design_profile==='modern'?'right':'center',prompt,seed:parseInt(digest(day+'|'+slot).slice(0,7),16),cinematic:mode,experience,interactive_html:personalized,...(gift?{gift_variant:giftVariant}:!personalized?{storyboard:3}: {})};
}

// Premium 2027 seasonal cards: one new original background per day, with a
// locally rendered jewel-letter reveal and real animated fireworks. No extra AI call.
const JEWEL_SCENES=[
 ['Amethyst Midnight','royal violet, indigo and champagne gold','a spectacular modern waterfront skyline, glass towers, golden windows and purple reflections in the river'],
 ['Emerald Celebration','deep emerald, teal and antique gold','a grand illuminated European waterfront with architectural towers and gold reflections, distant snow-covered roofs'],
 ['Ruby Midnight','ruby, plum and warm copper','a luxurious harbor skyline framed by subtle far-edge winter garlands and candlelit terraces, warm reflected lights'],
 ['Sapphire Skyline','cobalt, midnight sapphire and platinum','a snowy mountain resort and elegant illuminated town on a tranquil lake, crisp deep blue reflections'],
 ['Champagne Horizon','midnight navy and amber gold','an elegant coastal city at midnight with glittering water, distant architectural landmarks and illuminated piers'],
 ['Rose Gold Celebration','blush mauve and antique rose gold','a romantic distant city silhouette with warm window lights and luminous rose-purple mist above a river'],
 ['Celestial Gala','deep indigo and gold','a majestic castle and winter town with warm windows across a quiet lake, rich celestial night sky'],
 ['Violet Marina','amethyst and rose gold','a dazzling marina and modern city, elegant glowing bridges and iridescent water'],
 ['Golden Winter Night','dark pine and golden amber','an ornate winter palace skyline with glowing windows, a frozen reflecting pool and golden lights'],
 ['Pearl Midnight','midnight blue and pearl gold','a luminous art deco cityscape across a blue harbor beneath soft cloud formations']
];
function jewelRecipe(day,slot){
 const n=Math.round((Date.parse(day)-Date.parse('2026-12-27'))/86400000);
 const [concept,palette,scene]=JEWEL_SCENES[n%JEWEL_SCENES.length];
 return {id:'cloud-'+day+'-'+slot+'-new-year',title:'New Year 2027 – '+concept,
 headline:['Happy','New Year','2027'],message:'May 2027 bring you joy, peace and beautiful new beginnings.',
 category:'New Year',keywords:['new year 2027','happy new year','fireworks','animated greeting','luxury card','MP4','GIF'],
 price_usd:1.49,interactive_html:false,visual_style:'jewel-new-year',experience:'cinematic',cinematic:'firework',jewel_variant:n,
 prompt:'Original portrait 9:16 luxury cinematic night photograph. '+scene+'. Jewel palette: '+palette+'. Detailed illuminated architecture and reflections occupy the lower quarter only; leave the upper 75 percent as spacious atmospheric dark richly colored sky with soft natural cloud textures for animated gold lettering and fireworks added later. Natural cinematic depth, rich saturation, high-end professional photography. NO fireworks, no sparks, no letters, no words, no numerals, no watermark, no people. No empty black strip.',
 seed:parseInt(digest(day+'|'+slot).slice(0,7),16)};
}
// From Dec 29 use independent visual concepts, never the fixed jewel lettering or
// photographic gift asset. An existing manifest is still immutable.
const FRESH_SEASONAL=[
 ['Midnight in Bloom','firework',['Welcome','2027'],'May new beginnings bloom into beautiful memories.','a spectacular close-up of champagne-colored and deep violet orchids with crystal droplets and golden botanical ornaments, beyond them a softly glowing midnight sky, floral fine-art photograph','editorial',7],
 ['The Golden Hour','countdown',['Cheers to','2027'],'Here is to hope, joy and unforgettable moments.','an ornate antique astronomical observatory, a curved brass telescope framing a luminous winter moon, golden stars and indigo-blue velvet sky, rich engraved architecture','cinema',8],
 ['First Snow of 2027','snow',['Happy New Year','2027'],'May every new day bring a little magic.','a majestic frosted evergreen forest framing a candlelit glass snow globe on a snowy stone pedestal, jewel-like icy branches and delicate tiny houses, silver and sapphire','poster',0],
 ['The Midnight Waltz','firework',['Happy','New Year','2027'],'Let the new year dance with happiness.','an extravagant black-and-gold masquerade still life, velvet mask, gold feathers, pearl garlands and silk ribbons around a moonlit arched window, rich baroque textures','nocturne',3],
 ['A Sky Full of Wishes','heart',['Make a Wish','2027'],'May the coming year be kind to your heart.','a sweeping star-filled lavender sky over violet mountains and a tranquil lake, luminous wildflowers framing the foreground, dreamy celestial photography','poetry',5],
 ['Daybreak 2027','dawn',['Hello','2027'],'A beautiful new chapter begins today.','a spectacular rose-gold sunrise through a monumental garden arch, frost on roses, rich greenery and amber lanterns, distant pale mountains, cinematic depth','deco',9],
 ['Crystal Celebration','firework',['Celebrate','2027'],'Wishing you brilliant moments and endless reasons to smile.','an opulent arrangement of faceted crystal stars, luminous suspended gold ribbons, sculptural midnight-blue satin and tiny reflected highlights, festive editorial photography','modern',6],
 ['A Thousand New Dreams','countdown',['New Year','New Dreams','2027'],'May this year take you somewhere wonderful.','a magical vintage railway platform with glowing lanterns and snow, an elegant emerald steam train framed by a vast vaulted station, midnight navy and warm amber','letterpress',4]
];
// More distinct photographic subjects for the everyday slots, including Birthday
// alternatives that need neither a box nor the old jewel overlay.
const FRESH_EVERYDAY=[
 ['Birthday','Birthday in Bloom','garden',['Happy','Birthday'],'May your day bloom with beautiful surprises.','lush blush peonies and luminous butterflies around a magnificent tiered birthday cake, a sunlit botanical glasshouse with rich foliage'],
 ['Love','Moonlit Promise','heart',['With All','My Love'],'You make my world a little more magical.','an enchanting moonlit rose garden with ruby petals and luminous lanterns, fine-art romantic photography'],
 ['Thank You','A Little Sunshine','dawn',['Thank','You'],'Your kindness made my world brighter.','an abundant bouquet of sunflowers in antique blue porcelain in warm morning sunlight, amber glass and scattered petals'],
 ['Anniversary','Together Under the Stars','heart',['Happy','Anniversary'],'Here’s to a lifetime of beautiful memories.','a tranquil midnight lake beneath a star-filled sky with two distant silhouettes, luminous water lilies and soft golden reflections'],
 ['Birthday','Butterfly Birthday','garden',['Make a','Birthday Wish'],'May today be as wonderful as you are.','an overflowing enchanted garden of purple orchids, roses and lifelike iridescent butterflies, a magical floral arch with sunbeams'],
 ['Friendship','A Cup of Happiness','dawn',['For a','Dear Friend'],'Life is more beautiful with a friend like you.','two ornate porcelain teacups on a sunlit garden table among wildflowers, delicate fabrics and beautiful golden morning light'],
 ['Congratulations','Champagne Stardust','firework',['Congratulations'],'You deserve every wonderful thing coming your way.','a luxurious arrangement of crystal stars, champagne-colored silk ribbons and sparkling cut-glass decorations on a rich obsidian surface'],
 ['Get Well Soon','A Garden of Hope','garden',['Get Well','Soon'],'Sending warmth, strength and brighter days ahead.','a peaceful garden of white daisies and lavender with soft morning mist, dewdrops and warm sunlit pathways'],
 ['Birthday','Midnight Birthday Gala','firework',['Happy','Birthday'],'Wishing you a brilliant celebration.','a detailed dramatic black and silver birthday celebration with a magnificent sculptural cake, silver balloons, candlelight and mirrored surfaces'],
 ['Winter Wishes','A Winter Fairytale','snow',['Warm Winter','Wishes'],'May little moments bring you warmth and joy.','a miniature fairy-tale village inside an exquisite crystal snow globe surrounded by candles and frosted evergreen branches'],
 ['Good Morning','Morning in Paradise','dawn',['Good','Morning'],'May today bring you peace and little moments of happiness.','a magnificent sunrise above a mountain meadow of wildflowers, porcelain tea service in the foreground, delicate golden mist'],
 ['Thank You','Petals of Gratitude','petals',['With','Gratitude'],'Thank you for making a difference.','a lavish arrangement of coral tulips and ivory roses with flowing silk and pearls around an antique window, rich warm natural light'],
 ['Birthday','A Celestial Birthday','heart',['Happy','Birthday'],'May all your dreams reach the stars.','a whimsical celestial birthday scene with a sculpted crescent moon, stars, gold ribbons and ornate violet flowers, midnight-blue atmosphere'],
 ['Love','A Thousand Roses','garden',['You Are','My Everything'],'Every day is more beautiful with you.','a luxurious crimson rose-covered arch opening toward a sunlit garden, soft floating petals and rich cinematic shadows'],
 ['Congratulations','The Brightest Star','firework',['Shine','Bright'],'Celebrate all that you have achieved.','an elegant star-shaped crystal sculpture on dark velvet amid radiant gold accents, a dramatic spotlight and polished reflections'],
 ['Anniversary','Our Golden Moments','heart',['Forever','Together'],'May our story grow more beautiful every year.','an exquisite still life of intertwined golden rings among ivory garden roses, antique lace and candlelit crystal']
];
function freshRecipe(day,slot,year,month,date){
 const cycle=Math.floor((Date.parse(day)-Date.parse('2026-12-29'))/86400000);
 const seasonal=slot===1&&((month===12&&date>=29)||(month===1&&date<=5));
 const personal=slot===2;
 const idx=(cycle*5+(slot-1)*4)%FRESH_EVERYDAY.length;
 const valentine=slot===1&&((month===1&&date>=20)||(month===2&&date<=14));
 const love=FRESH_EVERYDAY[cycle%2===0?1:13];
 // Eight independent seasonal art directions; no repeat during a season.
 const [category,concept,mode,headline,message,scene,profile,style]=seasonal
   ? ['New Year',...FRESH_SEASONAL[((month===12?date-29:date+2)%8+8)%8]]
   : [...(valentine?['Valentine',love[1],love[2],['Happy','Valentine’s Day'],love[4],love[5]]:FRESH_EVERYDAY[idx]),DESIGN_PROFILES[(cycle+slot*5)%DESIGN_PROFILES.length][0],(cycle*3+slot*4)%10];
 const art=DESIGN_PROFILES.find(p=>p[0]===profile);
 const target=month===12?year+1:year;
 const lines=seasonal?headline.map(s=>s.replaceAll('2027',String(target))):headline;
 const palette=COLORS[(cycle+slot*2)%COLORS.length];
 const treatments=[
  ['','rich realistic editorial photography, luminous depth'],
  ['Art Nouveau','ornate Art Nouveau botanical styling, asymmetric sweeping forms, close detail'],
  ['Crystal Light','dramatic refracted rainbow light and crisp crystalline textures'],
  ['Soft Focus','romantic macro photography with a very shallow depth of field, foreground bokeh'],
  ['Velvet Night','low-key theatrical photography, sculptural chiaroscuro and velvet textures'],
  ['Watercolor Dream','luxury hand-painted watercolor and delicate gold leaf, textured fine-art paper'],
  ['Morning Glow','bright natural backlight, translucent organic details and pastel reflections'],
  ['Vintage Cinema','rich period-film color grading, atmospheric haze and practical lantern lighting'],
  ['Opal','iridescent pearl surfaces, soft lilac reflections and sophisticated opaline translucency'],
  ['Gilded','ornate baroque detail, metallic highlights and dramatic directional lighting'],
  ['Silhouette','striking backlit silhouette composition, luminous horizon and layered foreground'],
  ['Botanical','lush botanical detail with graceful organic framing and tactile natural textures']
 ];
 const [edition,treatment]=treatments[Math.floor(cycle/16)%treatments.length];
 const prompt='Vertical 9:16 full-bleed photograph of a real decorative scene: '+scene+'. Visual treatment: '+treatment+'. Palette accents: '+palette+'. Composition: '+art[3]+'. A naturally darker atmospheric '+art[2]+' pocket. Rich tactile textures, beautiful foreground and background, cinematic light. Only physical scenery and natural objects, a continuous artistic image edge to edge. No phone, display screen, interface, icons, buttons, dashboard, calendar, graphic layout, labels, printed writing, letters, digits, brand marks, watermark, or signage. '+(mode==='firework'?'Clear atmospheric sky with no drawn fireworks.':'');
 return {id:'cloud-'+day+'-'+slot+'-'+slug(category),title:category+(seasonal?' '+target:'')+' – '+(seasonal?concept.replaceAll('2027',String(target)):concept+(edition?' – '+edition:''))+(personal?' | Interactive Card':''),headline:lines,message,category,keywords:[category.toLowerCase(),personal?'interactive card':'cinematic card','animated greeting','MP4','GIF'],price_usd:1.49,visual_style:personal?'story-realistic-v4':'rich-new-year',cinematic:mode,experience:personal?'personalizable':'cinematic',interactive_html:personal,design_profile:profile,text_layout:art[1],motion_style:style,prompt,seed:parseInt(digest(day+'|'+slot).slice(0,7),16)};
}

export function recipe(day,slot){
  const [year,month,date]=day.split('-').map(Number),n=Math.floor(Date.UTC(year,month-1,date)/86400000);
  if(day>='2026-12-29')return freshRecipe(day,slot,year,month,date);
  if(slot===1&&day>='2026-12-27'&&day<='2027-01-05')return jewelRecipe(day,slot);
  if(day>='2026-12-27')return storyRecipe(day,slot,year,month,date,n);
  // Prioritize the upcoming New Year from Dec 22 through Jan 1 without changing historical manifests.
  if((month===12&&date>=22)||(month===1&&date===1)||(slot===1&&month===1&&date<=5))return cinematicDirection(newYearRecipe(day,slot,year,month,n),day,slot,n);
  // Reserve one slot during the relevant seasonal window, otherwise rotate occasions.
  let theme=(n*2+slot)%8;
  if(slot===2&&day>='2026-12-25'){
    theme=(n+slot)%8;
    if(theme===(n*2+1)%8)theme=(theme+1)%8;
    if(month===2&&date<=14&&date%2===0)theme=10;
  }
  if(slot===1){
    if(month===12&&date<=25)theme=8;
    else if(month===12&&date>=26||month===1&&date<=5)theme=9;
    else if(month===2&&date<=14)theme=10;
    else if(month===4&&date<=20)theme=11;
  }
  const [category,headline,message,...scenes]=THEMES[theme];
  const scene=scenes[Math.floor(n/4+slot)%scenes.length],color=COLORS[(n+slot)%COLORS.length];
  const seed=parseInt(digest(day+'|'+slot).slice(0,7),16);
  const art=artDirection(n,slot);
  const prompt=day>='2026-12-24'?`Vertical 9:16 premium greeting card BACKGROUND, richly textured luxury editorial photography, ${scene}, color palette ${color}. Art direction: ${art.composition}. Integrate a naturally darker low-contrast ${art.position} pocket for readable typography without obscuring the main subject. Layered foreground and background, realistic lighting and abundant decor, no empty black band, no flat gradient. No text, no letters, no numerals, no logo, no watermark, no people.`:`Vertical 9:16 premium greeting card BACKGROUND, luxury editorial photography, ${scene}, color palette ${color}, photorealistic tactile details, cinematic depth of field. Composition is essential: objects and flowers occupy LOWER 60 percent only, upper 40 percent plain uncluttered dark softly lit negative space for later typography, main subject near bottom, subtle decorative glimmers along edges. Beautiful dramatic professional lighting, high detail, no text, no typography, no letters, no logo, no watermark, no people.`;
  return cinematicDirection({id:`cloud-${day}-${slot}-${slug(category)}`,title:`${category} – ${color.replace(/\b\w/g,c=>c.toUpperCase())}`,headline,message,category,keywords:[category.toLowerCase(),'animated greeting card','luxury digital card','MP4','GIF'],price_usd:1.49,motion_style:(n*2+slot)%6,...(day>='2026-12-24'?{design_profile:art.design_profile,text_layout:art.text_layout}:{}),prompt,seed},day,slot,n);
}
export async function imageRequest(account,token,entry,fetcher=fetch){
  if(!/^[a-f0-9]{32}$/i.test(account))throw new Error('Invalid Cloudflare Account ID');
  const form=new FormData();
  for(const [k,v] of Object.entries({prompt:entry.prompt,width:entry.storyboard===3?H:W,height:entry.storyboard===3?W:H,seed:entry.seed}))form.append(k,String(v));
  const res=await fetcher(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`,{method:'POST',headers:{Authorization:'Bearer '+token},body:form,signal:AbortSignal.timeout(120000),redirect:'error'});
  if(!res.ok)throw new Error(`Cloudflare generation failed (HTTP ${res.status}). No automatic retry or paid fallback.`);
  const js=await res.json(),encoded=js.result?.image;
  if(js.success===false||typeof encoded!=='string'||encoded.length>25_000_000)throw new Error('Cloudflare returned no valid image');
  const bytes=Buffer.from(encoded,'base64');
  let ext;
  if(bytes.subarray(0,3).equals(Buffer.from([255,216,255])))ext='jpg';
  else if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))ext='png';
  else throw new Error('Unexpected image format');
  if(bytes.length<2000||bytes.length>15_000_000)throw new Error('Unexpected image size');
  return {bytes,ext};
}
async function exists(p){try{await stat(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
export async function generateDay(root,day,count,credentials,request=imageRequest){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||![1,2].includes(count))throw new Error('Maximum two images per day');
  if(credentials.freePlanConfirmed!==true)throw new Error('Cloudflare Workers Free plan confirmation required');
  await mkdir(root,{recursive:true});
  for(let slot=1;slot<=count;slot++){
    const dir=join(root,`cloud-${day}-${slot}`);
    await mkdir(dir,{recursive:true});
    const manifest=join(dir,'manifest.json'),attempt=join(dir,'attempt.json');
    if(await exists(manifest)){console.log('Already generated:',day,slot);continue;}
    const entry=recipe(day,slot);
    // This exclusive marker caps API attempts even after interrupted runs.
    try{await writeFile(attempt,JSON.stringify({day,slot,model:MODEL}),{flag:'wx'});}catch(e){if(e.code==='EEXIST'){console.log('Skipped prior attempt:',day,slot,'(no automatic retry)');continue;}throw e;}
    console.log('Generating original artwork:',entry.category,day,slot);
    const {bytes,ext}=await request(credentials.account,credentials.token,entry);
    const image='artwork.'+ext;
    await writeFile(join(dir,image),bytes,{flag:'wx'});
    const output={...entry,image,source_model:MODEL,source_sha256:digest(bytes)};
    await writeFile(manifest+'.tmp',JSON.stringify([output],null,2),{flag:'wx'});
    await rename(manifest+'.tmp',manifest);
    console.log('Artwork saved privately:',dir);
  }
}
async function cli(){
  const [root,day,count]=process.argv.slice(2);
  if(!root)throw new Error('Queue directory required');
  let input='';for await(const chunk of process.stdin)input+=chunk;
  await generateDay(root,day,Number(count),JSON.parse(input));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)cli().catch(e=>{console.error(e.message);process.exitCode=1;});
