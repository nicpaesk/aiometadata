// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { foldLatinAccents, normalizeTmdbKeywordName as normalize } from './tmdb-keyword-index';

// Common translations are resolved by label, so unavailable tags cannot create
// a catalog. Other topics in these frames fall back to the full local index.
const labels = {
  christmas: {
    fr: 'Noël', es: 'Navidad', pt: 'Natal', de: 'Weihnachten', it: 'Natale', nl: 'Kerst',
    pl: 'Boże Narodzenie', ru: 'Рождество', ar: 'عيد الميلاد', zh: '圣诞节', ja: 'クリスマス', ko: '크리스마스',
  },
  'time travel': {
    fr: 'Voyage dans le temps', es: 'Viajes en el tiempo', pt: 'Viagem no tempo', de: 'Zeitreisen',
    it: 'Viaggi nel tempo', nl: 'Tijdreizen', pl: 'Podróże w czasie', ru: 'Путешествия во времени',
    ar: 'السفر عبر الزمن', zh: '时间旅行', ja: 'タイムトラベル', ko: '시간 여행',
  },
  horror: {
    fr: 'Horreur', es: 'Terror', pt: 'Terror', de: 'Horror', it: 'Horror', nl: 'Horror',
    pl: 'Horror', ru: 'Ужасы', ar: 'الرعب', zh: '恐怖', ja: 'ホラー', ko: '공포',
  },
  'science fiction': {
    fr: 'Science-fiction', es: 'Ciencia ficción', pt: 'Ficção científica', de: 'Science-Fiction', it: 'Fantascienza',
    nl: 'Sciencefiction', pl: 'Fantastyka naukowa', ru: 'Научная фантастика', ar: 'الخيال العلمي',
    zh: '科幻', ja: 'SF', ko: 'SF',
  },
  superhero: {
    fr: 'Super-héros', es: 'Superhéroes', pt: 'Super-heróis', de: 'Superhelden', it: 'Supereroi', nl: 'Superhelden',
    pl: 'Superbohaterowie', ru: 'Супергерои', ar: 'الأبطال الخارقون', zh: '超级英雄', ja: 'スーパーヒーロー', ko: '슈퍼히어로',
  },
  ghost: {
    fr: 'Fantômes', es: 'Fantasmas', pt: 'Fantasmas', de: 'Geister', it: 'Fantasmi', nl: 'Spoken',
    pl: 'Duchy', ru: 'Призраки', ar: 'الأشباح', zh: '鬼', ja: '幽霊', ko: '귀신',
  },
  vampire: {
    fr: 'Vampires', es: 'Vampiros', pt: 'Vampiros', de: 'Vampire', it: 'Vampiri', nl: 'Vampiers',
    pl: 'Wampiry', ru: 'Вампиры', ar: 'مصاصو الدماء', zh: '吸血鬼', ja: '吸血鬼', ko: '뱀파이어',
  },
  dinosaur: {
    fr: 'Dinosaures', es: 'Dinosaurios', pt: 'Dinossauros', de: 'Dinosaurier', it: 'Dinosauri', nl: 'Dinosaurussen',
    pl: 'Dinozaury', ru: 'Динозавры', ar: 'الديناصورات', zh: '恐龙', ja: '恐竜', ko: '공룡',
  },
  'space travel': {
    fr: 'Voyage dans l’espace', es: 'Viajes espaciales', pt: 'Viagens espaciais', de: 'Raumfahrt',
    it: 'Viaggi spaziali', nl: 'Ruimtereizen', pl: 'Podróże kosmiczne', ru: 'Космические путешествия',
    ar: 'السفر عبر الفضاء', zh: '太空旅行', ja: '宇宙旅行', ko: '우주 여행',
  },
  'alien invasion': {
    fr: 'Invasion extraterrestre', es: 'Invasión alienígena', pt: 'Invasão alienígena', de: 'Alien-Invasion',
    it: 'Invasione aliena', nl: 'Buitenaardse invasie', pl: 'Inwazja obcych', ru: 'Вторжение инопланетян',
    ar: 'غزو فضائي', zh: '外星人入侵', ja: '宇宙人の侵略', ko: '외계인 침공',
  },
  'world war ii': {
    fr: 'Seconde Guerre mondiale', es: 'Segunda Guerra Mundial', pt: 'Segunda Guerra Mundial',
    de: 'Zweiter Weltkrieg', it: 'Seconda guerra mondiale', nl: 'Tweede Wereldoorlog',
    pl: 'II wojna światowa', ru: 'Вторая мировая война', ar: 'الحرب العالمية الثانية',
    zh: '第二次世界大战', ja: '第二次世界大戦', ko: '제2차 세계 대전',
  },
  'world war i': {
    fr: 'Première Guerre mondiale', es: 'Primera Guerra Mundial', pt: 'Primeira Guerra Mundial',
    de: 'Erster Weltkrieg', it: 'Prima guerra mondiale', nl: 'Eerste Wereldoorlog',
    pl: 'I wojna światowa', ru: 'Первая мировая война', ar: 'الحرب العالمية الأولى',
    zh: '第一次世界大战', ja: '第一次世界大戦', ko: '제1차 세계 대전',
  },
  'end of the world': {
    fr: 'Fin du monde', es: 'Fin del mundo', pt: 'Fim do mundo', de: 'Weltuntergang',
    it: 'Fine del mondo', nl: 'Einde van de wereld', pl: 'Koniec świata', ru: 'Конец света',
    ar: 'نهاية العالم', zh: '世界末日', ja: '世界の終わり', ko: '세계 종말',
  },
  zombie: {
    fr: 'Zombies', es: 'Zombis', pt: 'Zumbis', de: 'Zombies', it: 'Zombi', nl: 'Zombies',
    pl: 'Zombie', ru: 'Зомби', ar: 'الزومبي', zh: '丧尸', ja: 'ゾンビ', ko: '좀비',
  },
  romcom: {
    fr: 'Comédie romantique', es: 'Comedia romántica', pt: 'Comédia romântica', de: 'Romantische Komödie',
    it: 'Commedia romantica', nl: 'Romantische komedie', pl: 'Komedia romantyczna',
    ru: 'Романтическая комедия', ar: 'كوميديا رومانسية', zh: '浪漫喜剧', ja: 'ラブコメ', ko: '로맨틱 코미디',
  },
  'artificial intelligence (a.i.)': {
    fr: 'Intelligence artificielle', es: 'Inteligencia artificial', pt: 'Inteligência artificial',
    de: 'Künstliche Intelligenz', it: 'Intelligenza artificiale', nl: 'Kunstmatige intelligentie',
    pl: 'Sztuczna inteligencja', ru: 'Искусственный интеллект', ar: 'الذكاء الاصطناعي',
    zh: '人工智能', ja: '人工知能', ko: '인공지능',
  },
} satisfies Record<string, Record<string, string>>;

export const translatedTopics = Object.keys(labels).map(normalize);

export function themeLocale(language = '') {
  return (language || '').split(/[-_]/)[0].toLowerCase();
}

const similarLabels = new Map(Object.entries({
  fr: 'Orthographe proche', es: 'Ortografía similar', pt: 'Grafia semelhante',
  de: 'Ähnliche Schreibweise', it: 'Grafia simile', nl: 'Vergelijkbare spelling',
  pl: 'Podobna pisownia', ru: 'Похожее написание', ar: 'تهجئة مشابهة',
  zh: '相似拼写', ja: '似た表記', ko: '비슷한 철자',
}));

export function similarSpellingLabel(language?: string): string {
  return similarLabels.get(themeLocale(language)) ?? 'Similar spelling';
}

export function translatedThemeTitle(label: string, language?: string): string | undefined {
  if (!Object.hasOwn(labels, label)) return undefined;
  const names: Record<string, string> = labels[label as keyof typeof labels];
  const code = themeLocale(language);
  return Object.hasOwn(names, code) ? names[code] : undefined;
}

const translations = new Map<string, string>();
function translate(label: keyof typeof labels, ...terms: string[]) {
  for (const term of terms) translations.set(foldLatinAccents(normalize(term)), normalize(label));
}
for (const [label, names] of Object.entries(labels)) {
  translate(label as keyof typeof labels, ...Object.values(names));
}
translate('christmas', 'kerstmis', 'świętach bożego narodzenia', 'рождестве', '聖誕節', '圣诞', '聖誕');
translate('time travel', 'voyages dans le temps', 'viaje en el tiempo', 'viagens no tempo', 'viaggio nel tempo',
  'zeitreise', 'tijdreis', 'podróżach w czasie', 'путешествиях во времени', '時間旅行', 'タイムスリップ', '시간여행');
translate('world war ii', 'deuxième guerre mondiale', 'zweiten weltkrieg', 'II wojnie światowej',
  'второй мировой войне', 'вторую мировую войну', '二战', '二戰', '第二次世界大戰');
translate('world war i', 'ersten weltkrieg', 'I wojnie światowej', 'первой мировой войне', '第一次世界大戰');
translate('end of the world', 'końcu świata', 'конце света');
translate('horror', 'ужасов', 'ужасах', 'الرعب');
translate('superhero', 'superhéros', 'superbohaterach', 'супергероях', 'супергероев', 'الأبطال الخارقين', '超級英雄');
translate('ghost', 'fantôme', 'duchach', 'призраках', 'призраков');
translate('vampire', 'wampirach', 'вампирах', 'вампиров', 'مصاصي الدماء');
translate('dinosaur', 'dinozaurach', 'динозаврах', 'динозавров', '恐龍');
translate('space travel', 'voyages dans l’espace', 'viaje espacial', 'podróżach kosmicznych', 'космических путешествиях');
translate('alien invasion', 'invasions extraterrestres', 'inwazji obcych', 'вторжении инопланетян');
translate('zombie', 'zumbi', '喪屍', '僵尸');
translate('romcom', 'comédies romantiques', 'comedias románticas', 'comédias românticas', 'commedie romantiche');
translate('artificial intelligence (a.i.)', 'sztucznej inteligencji', 'искусственном интеллекте');

// Share the same vetted spellings between the optional indexer and its reader.
const aliasesByLabel = new Map<string, string[]>();
for (const [term, label] of translations) {
  const terms = aliasesByLabel.get(label) ?? [];
  terms.push(term);
  aliasesByLabel.set(label, terms);
}

export function translatedThemeTerms(label: string): readonly string[] {
  return aliasesByLabel.get(normalize(label)) ?? [];
}

// Require a movie request for translated aliases. In particular, a bare
// title such as "Natal" can also have its own exact keyword.
const requestPrefix = /^(?:films? (?:sur|de|du|des|d['’]|avec|over)|pel[ií]culas? (?:de|sobre|con)|filmes? (?:de|sobre|com)|film (?:di|su|sul|sulla|sulle|sui|sugli)|filme? (?:über|ueber|uber|mit)|filmy (?:o|z)|фильмы (?:про|о|об)|[أا]فلام عن)\s+/u;
const article = /^(?:l|le|la|les|el|los|las|un|une|una|o|os|as|a|den|die|das|der|de|het|il|lo|i|gli)\s+/u;
const eastAsian = /^(?:关于|關於)?(.+?)(?:的|の|에 관한)?\s*(?:映画|电影|電影|영화)$/u;
const compounds = new Map([
  ['horrorfilme', 'horror'], ['horrorfilms', 'horror'], ['filmy grozy', 'horror'], ['фильмы ужасов', 'horror'],
  ['science-fiction-filme', 'science fiction'], ['sciencefictionfilms', 'science fiction'],
  ['superheldenfilme', 'superhero'], ['superheldenfilms', 'superhero'], ['geisterfilme', 'ghost'],
  ['películas navideñas', 'christmas'], ['peliculas navidenas', 'christmas'], ['filmes natalinos', 'christmas'],
  ['vampirfilme', 'vampire'], ['dinosaurierfilme', 'dinosaur'], ['vampierfilms', 'vampire'],
  ['weihnachtsfilme', 'christmas'], ['zeitreisefilme', 'time travel'],
  ['zombiefilme', 'zombie'], ['kerstfilms', 'christmas'], ['zombiefilms', 'zombie'],
]);

export function localizedTopic(spelling: string): { literal: string; canonical?: string } | null {
  const request = spelling.replace(/[.!?。！？]+$/u, '');
  const canonical = compounds.get(request);
  if (canonical) return { literal: spelling, canonical };
  const framed = spelling.replace(/^(films? d)['’]/u, '$1’ ').replace(requestPrefix, '');
  const literal = framed !== spelling ? framed : eastAsian.exec(request)?.[1]?.trim();
  if (!literal) return null;
  const key = foldLatinAccents(normalize(literal));
  const translated = translations.get(key) ?? translations.get(key.replace(article, ''));
  return { literal, canonical: translated };
}
