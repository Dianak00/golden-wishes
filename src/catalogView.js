// Presentation-only taxonomy. Preserve source product IDs and purchase URLs.
export const YEAR_COLLECTION = '2027 Greetings';
const aliases = {'new year':'New Year','new years':'New Year','new year greetings':'New Year','love & romance':'Love','romance':'Love','valentine':'Valentine','valentine’s day':'Valentine','valentine\'s day':'Valentine','thank you':'Thank You','thank-you':'Thank You','christmas':'Christmas','birthday':'Birthday','autumn':'Autumn','fall':'Autumn','for her':'For Her','for him':'For Him'};
export function categoryLabel(card) {
  const raw=String(card.category||'Other').trim();
  const key=raw.toLowerCase().replace(/\s+/g,' ');
  if(/^new year\s+\d{4}$/.test(key)||/^\d{4} greetings$/.test(key))return 'New Year';
  return aliases[key]||raw||'Other';
}
export function cardCategories(card) {
  const main=categoryLabel(card), result=new Set([main]);
  if(main==='New Year' && /\b2027\b/.test(card.title+' '+card.category))result.add(YEAR_COLLECTION);
  const audience=String(card.audience||'').toLowerCase();
  if(audience==='for her'||audience==='for her & him')result.add('For Her');
  if(audience==='for him'||audience==='for her & him')result.add('For Him');
  return [...result];
}
const priority=[YEAR_COLLECTION,'New Year','Christmas','Birthday','Love','Thank You','For Her','For Him','Anniversary','Valentine','Good Morning','Good Night','Thinking of You','Encouragement','Congratulations','Get Well Soon','Friendship','Easter','Autumn'];
export function availableCategories(cards) {
  const all=new Set(cards.flatMap(cardCategories));
  return [...priority.filter(c=>all.delete(c)),...[...all].sort((a,b)=>a.localeCompare(b))];
}
export function matchesCategory(card, category) {
  return category==='All'||cardCategories(card).includes(category);
}
export function newestFirst(cards) {
  const key=c=>{
    const m=/^gw-generated-cloud-(\d{4}-\d{2}-\d{2})-([12])-/.exec(c.id);
    if(m)return Date.parse(m[1]+'T00:00:00Z')+Number(m[2]);
    const ts=Date.parse(c.publishedAt||'');
    return Number.isFinite(ts)?ts:0;
  };
  return [...cards].sort((a,b)=>key(b)-key(a));
}
