// One shared question a day.
const { dayIn, daysBetween } = require('./dates');

const QUESTIONS = [
  'What is the smallest step you can take today?',
  'What got in your way this week, and what would make it easier?',
  'When in the day are you most likely to keep your word to yourself?',
  'What did you do recently that you almost did not do?',
  'Who would be glad to see you finish this?',
  'What will you say to yourself after a missed day?',
  'What can you prepare tonight to make tomorrow easier?',
  'Which habit is quietly working for you?',
  'What are you ready to stop putting off?',
  'What does a good ordinary day look like for you?',
  'What would make this goal half as hard?',
  'What have you learned about yourself since you began?',
  'What is one thing you will protect time for?',
  'Why did you choose this resolution and not another?',
];
// The same question for everyone, changing at midnight UTC.
function todaysQuestion() {
  const day = dayIn('UTC');
  const n = QUESTIONS.length;
  return { day, question: QUESTIONS[((daysBetween('2027-01-01', day) % n) + n) % n] };
}
module.exports = { todaysQuestion };
