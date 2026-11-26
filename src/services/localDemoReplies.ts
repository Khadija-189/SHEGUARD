/**
 * Local_Demo_Mode replies for Girl_AI (Req 11.3, 11.6, 11.8-11.11).
 * Prewritten, topic-based guidance. Not an AI model. Safety rules applied to
 * all text: no diagnosis, no medication names or dosages, no advice to
 * confront an abuser, no promise of confidentiality or safety.
 * Pure functions only: no logging, no storage of message content (Req 22.7).
 */
import type { ChatLanguage } from '../types';

export const LOCAL_DEMO_LABEL = 'Local demo mode (not a real AI model)';

export type GirlAiTopic =
  | 'menstrual'
  | 'pcos'
  | 'reproductive'
  | 'mental'
  | 'relationships'
  | 'harassment'
  | 'domesticViolence'
  | 'general'
  | 'selfHarm'
  | 'danger';

export const GIRL_AI_TOPICS: GirlAiTopic[] = [
  'menstrual',
  'pcos',
  'reproductive',
  'mental',
  'relationships',
  'harassment',
  'domesticViolence',
  'general',
  'selfHarm',
  'danger',
];

export interface LocalDemoReply {
  content: string;
  source: 'local-demo';
  topic: GirlAiTopic;
  language: ChatLanguage;
}

type Localized = Record<ChatLanguage, string>;

const DISCLAIMER: Localized = {
  en: 'This is general information and does not replace a doctor, counsellor or other professional.',
  ur: 'یہ عمومی معلومات ہیں اور ڈاکٹر، کاؤنسلر یا کسی ماہر کا متبادل نہیں ہیں۔',
  'ur-roman':
    'Yeh aam maloomat hain aur doctor, counsellor ya kisi mahir ka mutabadil nahin hain.',
};

const LABEL: Localized = {
  en: `[${LOCAL_DEMO_LABEL}]`,
  ur: `[${LOCAL_DEMO_LABEL}] — مقامی ڈیمو موڈ، حقیقی اے آئی نہیں`,
  'ur-roman': `[${LOCAL_DEMO_LABEL}] — Local demo mode, asli AI nahin`,
};

const REPLIES: Record<GirlAiTopic, Localized> = {
  menstrual: {
    en: 'Periods vary a lot from person to person in length, flow and cycle. Tracking your dates can help you notice what is usual for you. Rest, warmth, drinking water and gentle movement help some people feel more comfortable. If your periods stop, are very heavy, or the pain disrupts daily life, please see a doctor.',
    ur: 'ماہواری کا دورانیہ، بہاؤ اور سائیکل ہر لڑکی میں مختلف ہوتا ہے۔ اپنی تاریخیں نوٹ کرنے سے آپ کو اپنا معمول سمجھنے میں مدد ملتی ہے۔ آرام، گرمائش، پانی پینا اور ہلکی حرکت کچھ لوگوں کو سکون دیتی ہے۔ اگر ماہواری رک جائے، بہت زیادہ ہو، یا درد روزمرہ زندگی میں رکاوٹ بنے تو براہِ کرم ڈاکٹر سے ملیں۔',
    'ur-roman':
      'Mahwari ka dorania, bahao aur cycle har larki mein mukhtalif hota hai. Apni tareekhein note karne se aap apna mamool samajh sakti hain. Aaram, garmaish, pani peena aur halki harkat kuch logon ko sukoon deti hai. Agar mahwari ruk jaye, bohat zyada ho, ya dard rozmarra zindagi mein rukawat bane to doctor se milein.',
  },
  pcos: {
    en: 'PCOS/PCOD is a common hormonal topic that can involve irregular periods, skin or hair changes and other signs. Only a doctor can tell what is going on through an examination and tests. Balanced meals, regular movement and good sleep support general wellbeing. Consider booking a visit with a gynaecologist and writing down your symptoms beforehand.',
    ur: 'پی سی او ایس/پی سی او ڈی ہارمونز سے متعلق عام موضوع ہے جس میں بے قاعدہ ماہواری، جلد یا بالوں میں تبدیلی اور دیگر علامات ہو سکتی ہیں۔ صرف ڈاکٹر معائنے اور ٹیسٹوں سے بتا سکتا ہے کہ کیا ہو رہا ہے۔ متوازن کھانا، باقاعدہ حرکت اور اچھی نیند مجموعی صحت میں مدد دیتی ہے۔ گائناکالوجسٹ سے وقت لیں اور اپنی علامات پہلے لکھ لیں۔',
    'ur-roman':
      'PCOS/PCOD hormones se mutaliq aam mauzu hai jis mein be-qaida mahwari, jild ya baalon mein tabdeeli aur dusri alamaat ho sakti hain. Sirf doctor muaayne aur tests se bata sakta hai ke kya ho raha hai. Mutawazin khana, baqaida harkat aur achi neend mojooda sehat mein madad deti hain. Gynaecologist se waqt lein aur apni alamaat pehle likh lein.',
  },
  reproductive: {
    en: 'Understanding your body, pregnancy and reproductive health is your right. Reliable information comes from qualified doctors, midwives and trusted health services. For questions about a possible pregnancy, changes in your body or safe care, a health professional can give advice that fits you. You deserve respectful care and can bring a trusted person to the visit.',
    ur: 'اپنے جسم، حمل اور تولیدی صحت کو سمجھنا آپ کا حق ہے۔ قابلِ اعتماد معلومات مستند ڈاکٹروں، دائیوں اور معتبر صحت مراکز سے ملتی ہیں۔ ممکنہ حمل، جسمانی تبدیلیوں یا محفوظ نگہداشت کے بارے میں صحت کا ماہر آپ کے مطابق مشورہ دے سکتا ہے۔ آپ باوقار علاج کی حقدار ہیں اور کسی قابلِ اعتماد شخص کو ساتھ لے جا سکتی ہیں۔',
    'ur-roman':
      'Apne jism, hamal aur tauleedi sehat ko samajhna aap ka haq hai. Qabil-e-aitmaad maloomat mustanad doctors, daiyon aur mo\'tabar sehat markaz se milti hai. Mumkina hamal, jismani tabdeeliyon ya mehfooz nigahdasht ke baare mein sehat ka mahir aap ke mutabiq mashwara de sakta hai. Aap ba-waqar ilaaj ki haqdar hain aur kisi qabil-e-aitmaad shakhs ko saath le ja sakti hain.',
  },
  mental: {
    en: 'It sounds like you are carrying a lot, and your feelings matter. Slow breathing, writing your thoughts down, a short walk, and talking with someone you trust can ease the weight a little. If low mood, worry or sleeplessness lasts for weeks or affects daily life, a counsellor or doctor can help.',
    ur: 'لگتا ہے آپ بہت بوجھ اٹھا رہی ہیں، اور آپ کے جذبات اہم ہیں۔ آہستہ گہری سانس، اپنے خیالات لکھنا، مختصر چہل قدمی اور کسی قابلِ اعتماد شخص سے بات کرنا بوجھ کچھ کم کر سکتا ہے۔ اگر اداسی، فکر یا نیند کی کمی کئی ہفتوں تک رہے یا روزمرہ زندگی متاثر ہو تو کاؤنسلر یا ڈاکٹر مدد کر سکتے ہیں۔',
    'ur-roman':
      'Lagta hai aap bohat bojh utha rahi hain, aur aap ke jazbaat ahem hain. Aahista gehri saans, apne khayalat likhna, mukhtasar chehal qadmi aur kisi qabil-e-aitmaad shakhs se baat karna bojh kuch kam kar sakta hai. Agar udaasi, fikr ya neend ki kami kai hafton tak rahe ya rozmarra zindagi mutasir ho to counsellor ya doctor madad kar sakte hain.',
  },
  relationships: {
    en: 'Family and relationship problems can be painful and confusing. It can help to name what you feel, choose a calm moment to share it, and say what you need. You may also talk it through first with a trusted friend, relative or counsellor. Respect, safety and being able to say no are part of any healthy relationship.',
    ur: 'خاندانی اور رشتوں کے مسائل تکلیف دہ اور الجھن والے ہو سکتے ہیں۔ اپنے احساسات کو نام دینا، بات کرنے کے لیے پرسکون وقت چننا اور اپنی ضرورت بتانا مددگار ہو سکتا ہے۔ آپ پہلے کسی قابلِ اعتماد دوست، رشتہ دار یا کاؤنسلر سے بھی بات کر سکتی ہیں۔ عزت، تحفظ اور انکار کر سکنا ہر صحت مند رشتے کا حصہ ہیں۔',
    'ur-roman':
      'Khandani aur rishton ke masail takleef-deh aur uljhan wale ho sakte hain. Apne ehsasaat ko naam dena, baat karne ke liye pur-sukoon waqt chunna aur apni zaroorat batana madadgar ho sakta hai. Aap pehle kisi qabil-e-aitmaad dost, rishtedar ya counsellor se bhi baat kar sakti hain. Izzat, tahaffuz aur inkar kar sakna har sehatmand rishte ka hissa hain.',
  },
  harassment: {
    en: 'What you describe is not your fault. For harassment, bullying, cyberbullying or blackmail: keep screenshots, messages, dates and names somewhere safe, and do not delete them. Block or limit contact online where you can. Tell a trusted adult or friend, and consider reporting to the platform, your school or workplace, or the authorities. If you feel unsafe right now, use the SOS button.',
    ur: 'جو آپ بیان کر رہی ہیں اس میں آپ کا کوئی قصور نہیں۔ ہراسانی، بدسلوکی، سائبر بلنگ یا بلیک میلنگ کی صورت میں اسکرین شاٹس، پیغامات، تاریخیں اور نام کسی محفوظ جگہ رکھیں اور انہیں مٹائیں نہیں۔ آن لائن جہاں ممکن ہو رابطہ بلاک یا محدود کریں۔ کسی قابلِ اعتماد بڑے یا دوست کو بتائیں، اور پلیٹ فارم، اسکول یا دفتر، یا متعلقہ اداروں کو رپورٹ کرنے پر غور کریں۔ اگر ابھی خطرہ محسوس ہو تو ایس او ایس بٹن استعمال کریں۔',
    'ur-roman':
      'Jo aap bayan kar rahi hain us mein aap ka koi qusoor nahin. Harasani, bullying, cyberbullying ya blackmail ki soorat mein screenshots, paighamat, tareekhein aur naam kisi mehfooz jagah rakhein aur unhein mitayein nahin. Online jahan mumkin ho rabta block ya mehdood karein. Kisi qabil-e-aitmaad bade ya dost ko batayein, aur platform, school ya daftar, ya mutaliqa idaron ko report karne par ghaur karein. Agar abhi khatra mehsoos ho to SOS button istemal karein.',
  },
  domesticViolence: {
    en: 'I am sorry you are going through this. Violence at home is never your fault. Your safety comes first, so please do not try to confront or argue with the person hurting you. Think about reaching a trusted person, a women\'s support service, or a doctor who can record injuries. Plan where you could go and which important documents and numbers you could keep within reach. If you are in danger now, use the SOS button or call emergency services.',
    ur: 'مجھے افسوس ہے کہ آپ اس سے گزر رہی ہیں۔ گھر میں تشدد کبھی آپ کا قصور نہیں۔ آپ کی حفاظت سب سے پہلے ہے، اس لیے تکلیف دینے والے شخص کا سامنا کرنے یا بحث کرنے کی کوشش نہ کریں۔ کسی قابلِ اعتماد شخص، خواتین کی مدد کی سروس یا ایسے ڈاکٹر سے رابطے کا سوچیں جو چوٹوں کا ریکارڈ رکھ سکے۔ سوچیں کہ آپ کہاں جا سکتی ہیں اور اہم کاغذات اور نمبر کہاں رکھ سکتی ہیں۔ اگر ابھی خطرہ ہے تو ایس او ایس بٹن استعمال کریں یا ایمرجنسی سروسز کو کال کریں۔',
    'ur-roman':
      'Mujhe afsos hai ke aap is se guzar rahi hain. Ghar mein tashaddud kabhi aap ka qusoor nahin. Aap ki hifazat sab se pehle hai, is liye takleef dene wale shakhs ka samna karne ya behas karne ki koshish na karein. Kisi qabil-e-aitmaad shakhs, khawateen ki madad ki service ya aise doctor se rabte ka sochein jo chotein record kar sake. Sochein ke aap kahan ja sakti hain aur aham kaghazat aur numbers kahan rakh sakti hain. Agar abhi khatra hai to SOS button istemal karein ya emergency services ko call karein.',
  },
  general: {
    en: 'I am here to listen and share general guidance. You can ask about periods, PCOS, reproductive health, your mood, family or relationships, harassment, bullying, blackmail or violence at home. Tell me a little more about what is happening, or pick a topic below. If you are ever in danger, use the SOS button first.',
    ur: 'میں سننے اور عمومی رہنمائی دینے کے لیے یہاں ہوں۔ آپ ماہواری، پی سی او ایس، تولیدی صحت، موڈ، خاندان یا رشتوں، ہراسانی، بدسلوکی، بلیک میلنگ یا گھریلو تشدد کے بارے میں پوچھ سکتی ہیں۔ مجھے تھوڑا اور بتائیں کہ کیا ہو رہا ہے، یا نیچے سے کوئی موضوع چنیں۔ اگر کبھی خطرہ ہو تو پہلے ایس او ایس بٹن استعمال کریں۔',
    'ur-roman':
      'Main sunne aur aam rehnumai dene ke liye yahan hoon. Aap mahwari, PCOS, tauleedi sehat, mood, khandan ya rishton, harasani, bullying, blackmail ya gharelu tashaddud ke baare mein pooch sakti hain. Mujhe thoda aur batayein ke kya ho raha hai, ya neeche se koi mauzu chunein. Agar kabhi khatra ho to pehle SOS button istemal karein.',
  },
  selfHarm: {
    en: 'I am really sorry you are hurting this much. You matter, and you do not have to carry this alone. Please reach out to a trusted person right now, such as a family member, friend or someone you trust, and tell them how you feel. If you might act on these thoughts, contact local emergency services or a crisis service immediately.',
    ur: 'مجھے بہت افسوس ہے کہ آپ اتنی تکلیف میں ہیں۔ آپ اہم ہیں اور آپ کو یہ اکیلے اٹھانے کی ضرورت نہیں۔ براہِ کرم ابھی کسی قابلِ اعتماد شخص، جیسے خاندان کے فرد یا دوست، سے رابطہ کریں اور انہیں بتائیں کہ آپ کیسا محسوس کر رہی ہیں۔ اگر آپ ان خیالات پر عمل کر سکتی ہیں تو فوراً مقامی ایمرجنسی سروسز یا کرائسس سروس سے رابطہ کریں۔',
    'ur-roman':
      'Mujhe bohat afsos hai ke aap itni takleef mein hain. Aap ahem hain aur aap ko yeh akele uthane ki zaroorat nahin. Meherbani kar ke abhi kisi qabil-e-aitmaad shakhs, jaise ghar ke fard ya dost, se rabta karein aur unhein batayein ke aap kaisa mehsoos kar rahi hain. Agar aap in khayalat par amal kar sakti hain to foran muqami emergency services ya crisis service se rabta karein.',
  },
  danger: {
    en: 'Your safety comes first. If you are in immediate danger, press the SOS button and call local emergency services now. If you can, move toward a public place or people who can help.',
    ur: 'آپ کی حفاظت سب سے پہلے ہے۔ اگر آپ فوری خطرے میں ہیں تو ایس او ایس بٹن دبائیں اور ابھی مقامی ایمرجنسی سروسز کو کال کریں۔ ممکن ہو تو کسی عوامی جگہ یا ایسے لوگوں کی طرف جائیں جو مدد کر سکیں۔',
    'ur-roman':
      'Aap ki hifazat sab se pehle hai. Agar aap fori khatre mein hain to SOS button dabayein aur abhi muqami emergency services ko call karein. Mumkin ho to kisi awami jagah ya aise logon ki taraf jayein jo madad kar sakein.',
  },
};

const NO_VERIFIED_CRISIS: Localized = {
  en: 'No crisis service is verified yet in the Services Directory, so please contact emergency services or a trusted person.',
  ur: 'سروسز ڈائریکٹری میں ابھی کوئی کرائسس سروس تصدیق شدہ نہیں، اس لیے براہِ کرم ایمرجنسی سروسز یا کسی قابلِ اعتماد شخص سے رابطہ کریں۔',
  'ur-roman':
    'Services Directory mein abhi koi crisis service tasdeeq-shuda nahin, is liye meherbani kar ke emergency services ya kisi qabil-e-aitmaad shakhs se rabta karein.',
};

const VERIFIED_CRISIS_INTRO: Localized = {
  en: 'Verified local services:',
  ur: 'تصدیق شدہ مقامی سروسز:',
  'ur-roman': 'Tasdeeq-shuda muqami services:',
};

export interface CrisisServiceRef {
  name: string;
  number: string;
}

const has = (text: string, re: RegExp) => re.test(text);

/** Map message text to a reply topic. Safety topics are chosen by the caller. */
export function detectTopic(text: string): GirlAiTopic {
  const t = typeof text === 'string' ? text : '';
  if (has(t, /(domestic violence|beats? me|beating me|hits? me|husband.*(hit|beat)|marpeet|mar peet|maarta|marta|gharelu|tashaddud|مارپیٹ|تشدد|گھریلو)/i)) return 'domesticViolence';
  if (has(t, /(harass|bully|bullying|cyber|blackmail|stalk|threat|dhamki|harasani|ہراس|بلیک میل|دھمکی)/i)) return 'harassment';
  if (has(t, /(pcos|pcod|polycystic|پی سی او)/i)) return 'pcos';
  if (has(t, /(period|menstru|cramp|mahwari|mahawari|ماہواری|حیض)/i)) return 'menstrual';
  if (has(t, /(pregnan|reproductive|contracepti|hamal|hamil|حمل|تولیدی)/i)) return 'reproductive';
  if (has(t, /(anxi|depress|stress|sad|lonely|overwhelm|mood|panic|udaas|pareshan|tension|اداس|پریشان|ڈپریشن|تناؤ)/i)) return 'mental';
  if (has(t, /(family|parents|mother|father|marriage|husband|boyfriend|relationship|friend|ammi|abbu|rishta|shaadi|sasural|خاندان|رشتہ|شادی|ماں|والد)/i)) return 'relationships';
  return 'general';
}

/**
 * Pick a prewritten reply. Always returns a non-empty, labeled reply tagged
 * source 'local-demo' (Property 7). Unknown inputs fall back to 'general'/'en'.
 */
export function pickReply(
  topic: GirlAiTopic,
  language: ChatLanguage,
  crisisServices: CrisisServiceRef[] = [],
): LocalDemoReply {
  const lang: ChatLanguage = language === 'ur' || language === 'ur-roman' ? language : 'en';
  const key: GirlAiTopic = topic in REPLIES ? topic : 'general';
  const parts = [LABEL[lang], REPLIES[key][lang]];
  if (key === 'selfHarm') {
    if (crisisServices.length > 0) {
      parts.push(
        `${VERIFIED_CRISIS_INTRO[lang]} ${crisisServices.map((s) => `${s.name} (${s.number})`).join('; ')}`,
      );
    } else {
      parts.push(NO_VERIFIED_CRISIS[lang]);
    }
  }
  parts.push(DISCLAIMER[lang]);
  return { content: parts.join('\n\n'), source: 'local-demo', topic: key, language: lang };
}
