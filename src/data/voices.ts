import type { ScriptPreset, StylePreset, VoiceProfile } from '../types/tts';

export const VOICE_PROFILES: VoiceProfile[] = [
  {
    id: 'Kore',
    name: 'Kore',
    register: 'Balanced Alto',
    character: 'Clear, poised, and articulate with natural warmth',
    bestFor: 'Narration, Bengali prose, tutorials, and guides',
    sampleLine: 'আসসালামু আলাইকুম, আমি কোর। গল্প, বর্ণনা এবং যেকোনো উপস্থাপনার জন্য আমার কণ্ঠস্বর স্পষ্ট ও সাবলীল।',
  },
  {
    id: 'Puck',
    name: 'Puck',
    register: 'Bright Tenor',
    character: 'Upbeat, conversational, and expressive',
    bestFor: 'Podcasts, greetings, and engaging explainers',
    sampleLine: 'আসসালামু আলাইকুম, আমি পাক! পডকাস্ট, শুভেচ্ছা বার্তা আর প্রাণবন্ত আলোচনার জন্য আমি দারুণ উপযোগী।',
  },
  {
    id: 'Zephyr',
    name: 'Zephyr',
    register: 'Soft Soprano',
    character: 'Gentle, airy, and empathetic pacing',
    bestFor: 'Storytelling, wellness, and calm poetry',
    sampleLine: 'আসসালামু আলাইকুম, আমি জেফির। শান্ত ও কোমল সুরে কবিতা, গল্প কিংবা প্রশান্তিদায়ক বর্ণনা শোনাতে পারি।',
  },
  {
    id: 'Charon',
    name: 'Charon',
    register: 'Deep Baritone',
    character: 'Grounded, resonant, and authoritative',
    bestFor: 'Documentaries, news headlines, and announcements',
    sampleLine: 'আসসালামু আলাইকুম, আমি ক্যারন। সংবাদ পাঠ, তথ্যচিত্র এবং গম্ভীর ঘোষণার জন্য আমার ভরাট কণ্ঠস্বর ব্যবহার করতে পারেন।',
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    register: 'Dynamic Mid-Low',
    character: 'Crisp, focused, and steady under fast pacing',
    bestFor: 'Product demos, audiobooks, and dialogue co-host',
    sampleLine: 'আসসালামু আলাইকুম, আমি ফেনরির। অডিওবুক, প্রোডাক্ট ডেমো এবং সংলাপের জন্য স্পষ্ট ও দৃঢ় উচ্চারণ নিয়ে প্রস্তুত।',
  },
];

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'natural',
    label: 'Natural',
    direction: 'Natural, conversational, clear pronunciation',
  },
  {
    id: 'storyteller',
    label: 'Storyteller',
    direction: 'Warm, expressive storyteller with unhurried pacing',
  },
  {
    id: 'news',
    label: 'News Anchor',
    direction: 'Crisp, poised broadcast news anchor',
  },
  {
    id: 'cheerful',
    label: 'Cheerful',
    direction: 'Bright, welcoming, upbeat tone',
  },
  {
    id: 'calm',
    label: 'Calm & Soft',
    direction: 'Calm, gentle, measured studio voice',
  },
  {
    id: 'documentary',
    label: 'Documentary',
    direction: 'Thoughtful, resonant documentary narrator',
  },
];

export const EXPRESSIVE_CUES = [
  { token: '<breath>', label: 'Breath' },
  { token: '<laugh>', label: 'Laugh' },
  { token: '<gasp>', label: 'Gasp' },
  { token: '|mhm|', label: 'Mhm' },
  { token: '|yeah|', label: 'Yeah' },
];

export const SCRIPT_PRESETS: ScriptPreset[] = [
  {
    id: 'bn-story',
    title: 'বাংলা গল্প ও বর্ণনা',
    languageLabel: 'Bengali Narration',
    mode: 'single',
    voiceName: 'Kore',
    style: 'Warm, expressive Bengali storyteller with clear articulation',
    expressive: false,
    text: 'আসসালামু আলাইকুম ও স্বাগতম। আজকের এই শান্ত বিকেলে আমরা শুনব নদী তীরের একটি ছোট্ট শহরের গল্প, যেখানে প্রতিটি গলিতে লুকিয়ে আছে পুরোনো দিনের স্মৃতি আর সুর।',
  },
  {
    id: 'bn-news',
    title: 'বাংলা সংবাদ বুলেটিন',
    languageLabel: 'Bengali Broadcast',
    mode: 'single',
    voiceName: 'Charon',
    style: 'Clear, authoritative Bengali news anchor',
    expressive: false,
    text: 'সুপ্রভাত। আজকের প্রধান খবরে থাকছে—শহরের নতুন ডিজিটাল লাইব্রেরি আজ থেকেই সবার জন্য উন্মুক্ত করা হয়েছে এবং প্রথম দিনেই পাঠকদের ব্যাপক সাড়া মিলেছে।',
  },
  {
    id: 'en-product',
    title: 'Product Launch Voiceover',
    languageLabel: 'English Studio',
    mode: 'single',
    voiceName: 'Zephyr',
    style: 'Polished, modern, calm product narration',
    expressive: true,
    text: 'Meet a quieter way to create. <breath> Type your script in any language, choose a voice direction, and hear studio-ready speech in seconds.',
  },
  {
    id: 'bn-dialogue',
    title: 'বাংলা পডকাস্ট সংলাপ',
    languageLabel: 'Bengali Dual-Speaker',
    mode: 'dialogue',
    speakers: [
      {
        name: 'Arafat',
        voiceName: 'Puck',
        style: 'Friendly, curious Bengali podcast host',
      },
      {
        name: 'Nadia',
        voiceName: 'Kore',
        style: 'Thoughtful, articulate Bengali co-host',
      },
    ],
    lines: [
      {
        speaker: 'Arafat',
        text: 'কেমন আছো নাদিয়া? <breath> আজকে আমরা কথা বলব বাংলা টেক্সট থেকে ভয়েস তৈরির নতুন প্রযুক্তি নিয়ে।',
      },
      {
        speaker: 'Nadia',
        text: '|yeah| আমি ভালো আছি আরাফাত। সত্যি বলতে, এখন নিজের লেখা গল্প বা স্ক্রিপ্ট মুহূর্তেই স্পষ্ট উচ্চারণে শোনা যায়, এটা দারুণ ব্যাপার!',
      },
    ],
  },
  {
    id: 'en-dialogue',
    title: 'Tech Briefing Podcast',
    languageLabel: 'English Dual-Speaker',
    mode: 'dialogue',
    speakers: [
      {
        name: 'Alex',
        voiceName: 'Puck',
        style: 'Enthusiastic, bright podcast host',
      },
      {
        name: 'Sam',
        voiceName: 'Fenrir',
        style: 'Calm, analytical co-host',
      },
    ],
    lines: [
      {
        speaker: 'Alex',
        text: 'Welcome back! <breath> Today we are testing dual-speaker dialogue generation straight from raw script.',
      },
      {
        speaker: 'Sam',
        text: 'Right, |mhm| and the natural pauses between turns make it feel like an actual studio recording.',
      },
    ],
  },
];
