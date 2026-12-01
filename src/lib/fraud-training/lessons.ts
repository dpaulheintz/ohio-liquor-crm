// "Scam or Legit?" — the Learn section: 6 short lessons, shown before the 10-card test.
// EDIT THIS FILE to change the lessons. Each one should read in about 30 seconds.
//
//   mock      what's drawn: same fields as a card in cards.ts (format, sender, content, app, from, subject, look, scene)
//   flags     exactly 3 red flags. `mark` (optional) is text that appears word-for-word in the mockup
//             (the sender, the email address, or a phrase in the message); it gets a numbered pin that
//             matches the flag's number. Leave it out for flags about other versions of the scam.
//   whatToDo  one or two short sentences
//   rule      the Golden Rule it teaches (1-6, see GOLDEN_RULES in cards.ts)
//   rounds    which test rounds this lesson covers (for the "review this lesson" link on missed cards)
import type { FraudCard } from './cards';

export interface LessonFlag { text: string; mark?: string }
export interface Lesson {
  id: string;
  kicker: string;
  title: string;
  mock: Pick<FraudCard, 'format' | 'sender' | 'content' | 'app' | 'from' | 'subject' | 'look' | 'scene'>;
  flags: [LessonFlag, LessonFlag, LessonFlag];
  whatToDo: string;
  rule: 1 | 2 | 3 | 4 | 5 | 6;
}

export const LESSONS: Lesson[] = [
  {
    id: 'boss-text', kicker: 'Texts', title: 'The fake boss text', rule: 3,
    mock: {
      format: 'text', app: 'sms', sender: '(614) 555-0187',
      content: "Hey it's Adam. Stuck in a meeting, can't talk. Need 4 Visa gift cards ($200 each) for a client. Scratch the backs and text me pics.",
    },
    flags: [
      { text: 'A number you don’t have saved', mark: '(614) 555-0187' },
      { text: 'A rush, and they can’t talk', mark: "Stuck in a meeting, can't talk" },
      { text: 'Gift cards, and photos of the codes', mark: '4 Visa gift cards' },
    ],
    whatToDo: 'Don’t reply. Call Adam or your manager on a number you already have. Owners never ask staff to buy gift cards or send money.',
  },
  {
    id: 'tech-support', kicker: 'Phone calls', title: 'Fake tech support', rule: 4,
    mock: {
      format: 'call', sender: 'Toast Support', from: '(888) 555-0161',
      content: 'Your terminals stop working tonight unless you install AnyDesk so we can push the update. Then read me the code on the screen.',
    },
    flags: [
      { text: 'A scary deadline', mark: 'stop working tonight' },
      { text: 'They want remote access to the computer', mark: 'install AnyDesk' },
      { text: 'They ask for a code', mark: 'read me the code' },
    ],
    whatToDo: 'Hang up. Never give anyone remote access or login codes. Charles and the managers handle Toast.',
  },
  {
    id: 'fake-officials', kicker: 'At the door', title: 'Fake officials at the door', rule: 5,
    mock: {
      format: 'door', look: 'badge', sender: 'Says he’s a U.S. Marshal',
      content: 'I have a warrant for your manager over an unpaid fine. Pay the $1,500 now in cash and it goes away.',
    },
    flags: [
      { text: 'Threats to scare you into acting fast', mark: 'I have a warrant' },
      { text: 'Real officials never collect money on the spot', mark: 'Pay the $1,500 now in cash' },
      { text: 'Same trick: an “OIU agent” collecting a cash fine, or a “fire inspector” who wants cash to recertify' },
    ],
    whatToDo: 'Stay calm and polite, and get a manager. Real inspectors (health, TTB at the DSP) ask for the manager and never ask for money.',
  },
  {
    id: 'phishing-payroll', kicker: 'Email & payroll', title: 'Phishing and payroll scams', rule: 2,
    mock: {
      format: 'email', sender: 'Paycom', from: 'alerts@paycom-secure-login.com', subject: 'Action required: confirm your direct deposit',
      content: 'We couldn’t verify your direct deposit. Confirm your bank details within 24 hours at paycom-secure-login.com or your next paycheck will be delayed.',
    },
    flags: [
      { text: 'A look-alike website, not the real one', mark: 'alerts@paycom-secure-login.com' },
      { text: 'A deadline and a threat to your pay', mark: 'within 24 hours' },
      { text: 'Same trick: an owner emailing from Gmail to change their direct deposit, or a vendor saying “we changed banks”' },
    ],
    whatToDo: 'Don’t click. Type the real site yourself, and check any bank change by phone using a number you already have.',
  },
  {
    id: 'floor-payments', kicker: 'On the floor', title: 'Payment tricks on the floor', rule: 6,
    mock: {
      format: 'floor', scene: 'reader', sender: 'Card reader at table 12',
      content: 'The reader feels loose, and there’s a bulky piece over the card slot that wasn’t there yesterday.',
    },
    flags: [
      { text: 'Anything stuck on a reader, or a QR sticker over the real one', mark: 'bulky piece over the card slot' },
      { text: 'Fast cash swaps (“quick change”), fake bills, or card numbers typed from a photo' },
      { text: '“Refund it to my other card”' },
    ],
    whatToDo: 'Slow down. One transaction at a time, refunds only to the original card, and get a manager.',
  },
  {
    id: 'scam-texts', kicker: 'Everyday texts', title: 'Everyday scam texts', rule: 2,
    mock: {
      format: 'text', app: 'sms', sender: '28777',
      content: 'USPS: Your package is on hold for an unpaid $1.99 redelivery fee. Pay within 12 hrs: usps-redelivery-help.com',
    },
    flags: [
      { text: 'A tiny fee with a deadline', mark: 'unpaid $1.99 redelivery fee' },
      { text: 'A link that isn’t the real usps.com', mark: 'usps-redelivery-help.com' },
      { text: 'Same trick: unpaid toll texts, “reply with the 6-digit code,” and remote jobs that pay too well' },
    ],
    whatToDo: 'Don’t tap the link. Never share a code someone sent you.',
  },
];

/** The lesson to review for a missed test card (by round; texts split between the boss text and everyday scams). */
export function lessonForCard(card: Pick<FraudCard, 'round' | 'rule'>): number {
  switch (card.round) {
    case 1: return card.rule === 3 ? 0 : 5;
    case 2: return 1;
    case 3: return 2;
    case 4: return 3;
    default: return 4;
  }
}
