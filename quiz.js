const TIMER_SECONDS = 30;

let shuffled = [];
let current = 0;
let score = 0;
let timerInterval = null;
let timeLeft = TIMER_SECONDS;
let answered = false;
let userAnswers = [];

const $ = id => document.getElementById(id);

function show(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(screenId).classList.add('active');
}

function shuffle(arr) {
  return [...arr].sort(() => Math.random() - 0.5);
}

function startQuiz() {
  shuffled = shuffle(questions);
  current = 0;
  score = 0;
  userAnswers = [];
  $('live-score').textContent = 0;
  show('quiz-screen');
  loadQuestion();
}

function loadQuestion() {
  answered = false;
  const q = shuffled[current];

  $('question-counter').textContent = `Question ${current + 1} / ${shuffled.length}`;
  $('category-badge').textContent = q.category;
  $('question-text').textContent = q.question;
  $('next-btn').classList.add('hidden');

  const grid = $('options-grid');
  grid.innerHTML = '';

  const letters = ['A', 'B', 'C', 'D'];
  q.options.forEach((opt, i) => {
    const btn = document.createElement('button');
    btn.className = 'option-btn';
    btn.innerHTML = `<span class="opt-letter">${letters[i]}</span>${opt}`;
    btn.addEventListener('click', () => selectAnswer(i));
    grid.appendChild(btn);
  });

  startTimer();
}

function startTimer() {
  clearInterval(timerInterval);
  timeLeft = TIMER_SECONDS;
  updateTimerUI();

  timerInterval = setInterval(() => {
    timeLeft--;
    updateTimerUI();
    if (timeLeft <= 0) {
      clearInterval(timerInterval);
      timeUp();
    }
  }, 1000);
}

function updateTimerUI() {
  const bar = $('timer-bar');
  const text = $('timer-text');
  const pct = (timeLeft / TIMER_SECONDS) * 100;
  bar.style.width = pct + '%';

  const warning = timeLeft <= 10;
  bar.classList.toggle('warning', warning);
  text.classList.toggle('warning', warning);
  text.textContent = timeLeft;
}

function timeUp() {
  if (answered) return;
  answered = true;
  revealAnswer(-1);
}

function selectAnswer(index) {
  if (answered) return;
  answered = true;
  clearInterval(timerInterval);
  revealAnswer(index);
}

function revealAnswer(selected) {
  const q = shuffled[current];
  const correct = q.answer;
  const isCorrect = selected === correct;

  if (isCorrect) {
    score++;
    $('live-score').textContent = score;
  }

  userAnswers.push({ question: q, selected, correct, isCorrect });

  const btns = $('options-grid').querySelectorAll('.option-btn');
  btns.forEach((btn, i) => {
    btn.disabled = true;
    if (i === correct) btn.classList.add('correct');
    else if (i === selected) btn.classList.add('wrong');
  });

  $('next-btn').classList.remove('hidden');
  $('next-btn').textContent = current + 1 < shuffled.length ? 'Next →' : 'See Results';
}

function nextQuestion() {
  current++;
  if (current < shuffled.length) {
    loadQuestion();
  } else {
    showResults();
  }
}

function showResults() {
  show('result-screen');
  $('final-score').textContent = score;
  $('live-score').textContent = score;

  const pct = score / shuffled.length;
  let title, emoji;
  if (pct === 1)       { title = 'Perfect Score!';      emoji = '🏆'; }
  else if (pct >= 0.8) { title = 'Outstanding!';        emoji = '⭐'; }
  else if (pct >= 0.6) { title = 'Well Played!';        emoji = '👏'; }
  else if (pct >= 0.4) { title = 'Not Bad!';            emoji = '🤔'; }
  else                 { title = 'Keep Practising!';    emoji = '📚'; }

  $('trophy').textContent = emoji;
  $('result-title').textContent = title;
  $('result-subtitle').textContent = `You answered ${score} out of ${shuffled.length} questions correctly.`;

  buildCategoryBreakdown();
}

function buildCategoryBreakdown() {
  const cats = {};
  userAnswers.forEach(({ question: q, isCorrect }) => {
    if (!cats[q.category]) cats[q.category] = { correct: 0, total: 0 };
    cats[q.category].total++;
    if (isCorrect) cats[q.category].correct++;
  });

  const wrap = $('category-breakdown');
  wrap.innerHTML = '';

  Object.entries(cats).forEach(([cat, { correct, total }]) => {
    const pct = (correct / total) * 100;
    const row = document.createElement('div');
    row.className = 'cat-row';
    row.innerHTML = `
      <span class="cat-name">${cat}</span>
      <div class="cat-bar-wrap"><div class="cat-bar" style="width:0%"></div></div>
      <span class="cat-score">${correct}/${total}</span>
    `;
    wrap.appendChild(row);
    setTimeout(() => row.querySelector('.cat-bar').style.width = pct + '%', 50);
  });
}

function showReview() {
  show('review-screen');
  const list = $('review-list');
  list.innerHTML = '';

  userAnswers.forEach(({ question: q, selected, correct, isCorrect }, idx) => {
    const item = document.createElement('div');
    item.className = `review-item ${isCorrect ? 'correct' : 'wrong'}`;

    const yourText = selected === -1
      ? '<span class="your-ans">No answer (time up)</span>'
      : `Your answer: <span class="your-ans">${q.options[selected]}</span>`;

    item.innerHTML = `
      <div class="review-q">${idx + 1}. ${q.question}</div>
      <div class="review-answer">
        Correct: <span class="correct-ans">${q.options[correct]}</span><br>
        ${isCorrect ? '' : yourText}
      </div>
    `;
    list.appendChild(item);
  });
}

// Event listeners
$('start-btn').addEventListener('click', startQuiz);
$('next-btn').addEventListener('click', nextQuestion);
$('retry-btn').addEventListener('click', startQuiz);
$('review-btn').addEventListener('click', showReview);
$('back-btn').addEventListener('click', () => show('result-screen'));
