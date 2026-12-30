// utils/quote-generate/skins/catalog.js
//
// The styles a user can pick, in the order a picker shows them. The one list
// for every client: scripts/export-styles.js hands it, with previews, to the
// bot and the web app. A style that is in the renderer but not here still
// renders; it is just not offered.

const { SKINS } = require('./index')

// Name, and the moment to use it. A style without such a moment does not belong
// here: nobody would know when to pick it.
const TITLES = {
  glass: { en: ['Glass', 'For any message'], uk: ['Скло', 'На будь-який випадок'] },
  classic: { en: ['Classic', 'Plain, like in the chat'], uk: ['Класика', 'Просто, як у чаті'] },

  capybara: { en: ['Capybara', 'Not bothered at all'], uk: ['Капібара', 'Спокій посеред хаосу'] },
  cat: { en: ['Cheeky cat', 'Sass and comebacks'], uk: ['Нахабний кіт', 'Зухвала відповідь і сарказм'] },
  dachshund: { en: ['Dachshund', 'Suspicious side-eye'], uk: ['Такса', 'Коли щось тут нечисто'] },
  frog: { en: ['Tired frog', 'Monday, work, life'], uk: ['Втомлена жаба', 'Понеділок, робота, життя'] },
  goose: { en: ['Goose', 'Shouting and chaos'], uk: ['Гусак', 'Коли хтось кричить капсом'] },
  tongue: { en: ['Good boy', 'Joy and compliments'], uk: ['Щасливий песик', 'Щира радість і компліменти'] },

  mugshot: { en: ['Mugshot', 'They confessed in the chat'], uk: ['Затримання', 'Коли зізнання вже в чаті'] },
  court: { en: ['Courtroom', 'Arguments and accusations'], uk: ['Зала суду', 'Суперечки й звинувачення'] },
  press: { en: ['Press conference', 'Excuses and big statements'], uk: ['Пресконференція', 'Виправдання й гучні заяви'] },
  toast: { en: ['Toast', 'That was a roast'], uk: ['Тостер', 'Коли когось підсмажили'] },

  sage: { en: ['Ancient sage', 'Accidental wisdom'], uk: ['Давній мудрець', 'Раптова життєва мудрість'] },
  legend: { en: ['Great mind', 'Nonsense worth a monument'], uk: ['Велика людина', 'Дурниця, гідна пам’ятника'] },
  movie: { en: ['Movie still', 'Drama and suspense'], uk: ['Кадр із фільму', 'Драма на весь екран'] },
  manga: { en: ['Manga', 'Strong feelings'], uk: ['Манга', 'Шок і вибух емоцій'] },
  receipt: { en: ['Receipt', 'Debts, prices, lists'], uk: ['Касовий чек', 'Борги, витрати й списки'] },

  notes: { en: ['Notes apology', 'A public apology'], uk: ['Нотатки', 'Публічне вибачення в чаті'] },
  review: { en: ['One star', 'Complaints about anything'], uk: ['Одна зірка', 'Скарги на що завгодно'] },
  post: { en: ['Post', 'Hot takes for the world'], uk: ['Допис', 'Думка для всього світу'] },
  chat: { en: ['Phone chat', 'Leaked private messages'], uk: ['Чат у телефоні', 'Злив приватного листування'] },
  npc: { en: ['Game character', 'Said like an NPC'], uk: ['Персонаж гри', 'Коли хтось говорить як NPC'] },
  error: { en: ['Error', 'That made no sense'], uk: ['Помилка', 'Коли логіка вийшла з чату'] },
  aero: { en: ['Glass window', 'Warnings and bad ideas'], uk: ['Попередження', 'Погані ідеї й застереження'] }
}

const CATALOG = Object.entries(TITLES).map(([id, { en, uk }]) => {
  const style = SKINS[id]
  return {
    id,
    title: { en: en[0], uk: uk[0] },
    when: { en: en[1], uk: uk[1] },
    group: !style ? 'basic' : style.skin.group || 'cards',
    // The user's bubble color applies; a skin has a palette of its own.
    color: !style
  }
})

module.exports = { CATALOG }
