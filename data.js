(() => {
  'use strict';

  const STORAGE_KEY = 'daily_planner_2027_v2';
  const YEAR = 2027;

  const THEME_PRESETS = {
    washi: {
      name: 'Washi',
      bg: '#FBF8F3',
      surface: '#F3EDE2',
      card: '#FFFFFF',
      ink: '#2B2A27',
      muted: '#6E6A61',
      border: '#E5DEC9',
      primary: '#4E6B58',
      primarySoft: '#E3ECE5',
      accent: '#D98A6C',
      accentSoft: '#F7EAE3',
      pondWater: '#6F988C',
      koiColor: '#E86A3C',
      moonSky: '#0B1636',
      moonColor: '#F4F6FC',
      forestBg: '#050807',
      fireflyColor: '#FFE46E',
      balloonSky: '#4FA9DC',
      balloonTint: '#D98A6C'
    },
    bento: {
      name: 'Bento',
      bg: '#F4F5F7',
      surface: '#E9ECEF',
      card: '#FFFFFF',
      ink: '#1A1D21',
      muted: '#5F6672',
      border: '#DCE0E5',
      primary: '#2563EB',
      primarySoft: '#E0EAFF',
      accent: '#F59E0B',
      accentSoft: '#FEF3C7',
      pondWater: '#3B7EA1',
      koiColor: '#F97316',
      moonSky: '#0F172A',
      moonColor: '#E2E8F0',
      forestBg: '#05070B',
      fireflyColor: '#FBBF24',
      balloonSky: '#3B82F6',
      balloonTint: '#F59E0B'
    },
    sakura: {
      name: 'Sakura',
      bg: '#FFF8FA',
      surface: '#FCEEF3',
      card: '#FFFFFF',
      ink: '#33222A',
      muted: '#7B5F6B',
      border: '#F3D6E0',
      primary: '#C95B82',
      primarySoft: '#FCE5EE',
      accent: '#E29578',
      accentSoft: '#FDECE5',
      pondWater: '#79A2A8',
      koiColor: '#F26B8A',
      moonSky: '#23132B',
      moonColor: '#FFE4F0',
      forestBg: '#0A0508',
      fireflyColor: '#FFB8D2',
      balloonSky: '#E69DB8',
      balloonTint: '#C95B82'
    },
    mint: {
      name: 'Mint',
      bg: '#F3FBF8',
      surface: '#E3F4ED',
      card: '#FFFFFF',
      ink: '#1B312A',
      muted: '#527368',
      border: '#CBE7DC',
      primary: '#1E8A6E',
      primarySoft: '#D9F2EA',
      accent: '#EE8B5C',
      accentSoft: '#FDECE3',
      pondWater: '#4FA397',
      koiColor: '#FF7B54',
      moonSky: '#0A2124',
      moonColor: '#D8FFF4',
      forestBg: '#040A08',
      fireflyColor: '#9EFFD6',
      balloonSky: '#5CC9B0',
      balloonTint: '#EE8B5C'
    },
    aurora: {
      name: 'Aurora',
      bg: '#F4F6FC',
      surface: '#E8ECF9',
      card: '#FFFFFF',
      ink: '#1D2238',
      muted: '#5E6585',
      border: '#D5DCF2',
      primary: '#5B5BD6',
      primarySoft: '#E7E7FB',
      accent: '#0EA5E9',
      accentSoft: '#E0F2FE',
      pondWater: '#3F6E9C',
      koiColor: '#F472B6',
      moonSky: '#111033',
      moonColor: '#D9E4FF',
      forestBg: '#06060D',
      fireflyColor: '#7DF9FF',
      balloonSky: '#6366F1',
      balloonTint: '#0EA5E9'
    },
    neon: {
      name: 'Neon',
      bg: '#0D1017',
      surface: '#161B26',
      card: '#1C2230',
      ink: '#F3F6FF',
      muted: '#9CA6C2',
      border: '#2B3448',
      primary: '#00E5A3',
      primarySoft: '#103B31',
      accent: '#FF4FD8',
      accentSoft: '#3D1938',
      pondWater: '#143B4D',
      koiColor: '#FF4FD8',
      moonSky: '#070514',
      moonColor: '#00F5D4',
      forestBg: '#030505',
      fireflyColor: '#00E5A3',
      balloonSky: '#1A1446',
      balloonTint: '#FF4FD8',
      isDark: true
    },
    ocean: {
      name: 'Ocean',
      bg: '#F2F8FB',
      surface: '#E1EFF6',
      card: '#FFFFFF',
      ink: '#132A38',
      muted: '#4E6E80',
      border: '#C6DFEC',
      primary: '#0F6E99',
      primarySoft: '#D8EEF8',
      accent: '#E07A5F',
      accentSoft: '#FBEAE5',
      pondWater: '#2C7DA0',
      koiColor: '#F4A261',
      moonSky: '#061D33',
      moonColor: '#E0F4FF',
      forestBg: '#04080C',
      fireflyColor: '#7CE8FF',
      balloonSky: '#2B8CBE',
      balloonTint: '#E07A5F'
    },
    garden: {
      name: 'Koi Garden',
      bg: '#16201D',
      surface: '#1E2C27',
      card: '#24342E',
      ink: '#F4EFE6',
      muted: '#A6B5AE',
      border: '#344941',
      primary: '#5FA87C',
      primarySoft: '#223D31',
      accent: '#F0894C',
      accentSoft: '#3D281D',
      pondWater: '#2F6E65',
      koiColor: '#F0894C',
      moonSky: '#0A1714',
      moonColor: '#F4EFE6',
      forestBg: '#040906',
      fireflyColor: '#F5C451',
      balloonSky: '#3A7D70',
      balloonTint: '#F0894C',
      isDark: true
    }
  };

  const NAV_GROUPS = [
    {
      label: 'Daily Core',
      items: [
        { id: 'overview', label: 'Overview', icon: '🏡' },
        { id: 'planner', label: 'Planner', icon: '☀️' },
        { id: 'calendar', label: 'Calendar', icon: '📅' }
      ]
    },
    {
      label: 'Habits & Goals',
      items: [
        { id: 'habits', label: 'Habits', icon: '✅' },
        { id: 'goals', label: 'Goals', icon: '🎯' },
        { id: 'fitness', label: 'Fitness', icon: '🏋️' },
        { id: 'finance', label: 'Finance', icon: '💰' }
      ]
    },
    {
      label: 'Mind & Growth',
      items: [
        { id: 'career', label: 'Career & learning', icon: '🚀' },
        { id: 'reading', label: 'Reading', icon: '📚' },
        { id: 'mood', label: 'Mood & energy', icon: '🌿' },
        { id: 'journal', label: 'Journal', icon: '✍️' },
        { id: 'one-percent', label: '1% better', icon: '📈' },
        { id: 'weekly-reflection', label: 'Weekly reflection', icon: '🪞' }
      ]
    },
    {
      label: 'Life & Vision',
      items: [
        { id: 'memories', label: 'Memories', icon: '📸' },
        { id: 'dream-board', label: 'Dream board', icon: '✨' },
        { id: 'countdowns', label: 'Countdowns', icon: '⏳' },
        { id: 'time-capsule', label: 'Time capsule', icon: '💌' },
        { id: 'life-timeline', label: 'Life timeline', icon: '🧭' }
      ]
    },
    {
      label: 'Analytics & Studio',
      items: [
        { id: 'year-in-pixels', label: 'Year in pixels', icon: '🟩' },
        { id: 'achievements', label: 'Achievements', icon: '🏆' },
        { id: 'reports', label: 'Reports', icon: '📊' },
        { id: 'settings', label: 'Settings', icon: '🎨' }
      ]
    }
  ];

  function createSeedDays() {
    const days = {};
    // Seed gentle realistic activity across early 2027 so Year in Pixels, Habits & Charts feel alive
    const start = new Date(YEAR, 0, 1);
    const moods = ['peaceful', 'energized', 'steady', 'peaceful', 'tired', 'energized', 'steady'];
    const habitIds = [
      'wake-6', 'morning-walk', 'drink-3l', 'vitamins',
      'stretch-breathe', 'read-20-pages', 'write-one-line',
      'skincare', 'no-screens-11'
    ];
    for (let i = 0; i < 166; i++) {
      const d = new Date(YEAR, 0, 1 + i);
      if (d.getFullYear() !== YEAR) break;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const count = 5 + ((i * 3) % 5); // 5..9 habits
      days[key] = {
        completed: habitIds.slice(0, Math.min(count, habitIds.length)),
        mood: moods[i % moods.length],
        energy: 3 + (i % 3),
        fitness: i % 2 === 0 ? 1 : 0,
        learning: i % 3 === 0 ? 2 : 1,
        spending: i % 4 === 0 ? 3 : 1,
        oneLine: i === 0 ? 'Started 2027 with clarity, a morning walk, and calm focus.' : '',
        notes: ''
      };
    }
    void start;
    return days;
  }

  function createInitialState() {
    return {
      version: 2,
      theme: {
        preset: 'washi',
        scene: 'koi', // 'koi' | 'moon' | 'firefly' | 'balloon'
        darkMode: false,
        rain: false,
        dayNight: 'day', // 'day' | 'night' | 'auto'
        pondWater: THEME_PRESETS.washi.pondWater,
        koiColor: THEME_PRESETS.washi.koiColor,
        moonSky: '#0B1636',
        moonColor: '#F4F6FC',
        forestBg: '#050807',
        fireflyColor: '#FFE46E',
        balloonSky: '#4FA9DC',
        balloonTint: '#FF7B72'
      },
      streak: {
        current: 166,
        best: 166,
        restPasses: 3,
        restPassesUsed: []
      },
      habits: [
        { id: 'wake-6', name: 'Wake up by 6', emoji: '⏰', group: 'morning', cue: 'Early quiet hour', weeklyTarget: 7, weeklyDone: 7 },
        { id: 'morning-walk', name: 'Morning walk', emoji: '🚶', group: 'morning', cue: 'Fresh air & sunlight', weeklyTarget: 7, weeklyDone: 6 },
        { id: 'drink-3l', name: 'Drink 3 litres', emoji: '💧', group: 'morning', cue: 'Hydration target', weeklyTarget: 7, weeklyDone: 6 },
        { id: 'vitamins', name: 'Vitamins', emoji: '💊', group: 'morning', cue: 'Daily essentials', weeklyTarget: 7, weeklyDone: 7 },
        { id: 'stretch-breathe', name: 'Stretch and breathe', emoji: '🧘', group: 'anytime', cue: 'Release tension', weeklyTarget: 6, weeklyDone: 5 },
        { id: 'read-20-pages', name: 'Read 20 pages', emoji: '📖', group: 'anytime', cue: 'Daily reading habit', weeklyTarget: 6, weeklyDone: 5 },
        { id: 'write-one-line', name: 'Write one line', emoji: '✍️', group: 'evening', cue: 'Capture today in a sentence', weeklyTarget: 7, weeklyDone: 6 },
        { id: 'skincare', name: 'Skincare', emoji: '✨', group: 'evening', cue: 'Evening routine', weeklyTarget: 7, weeklyDone: 7 },
        { id: 'no-screens-11', name: 'No screens after 11', emoji: '📵', group: 'evening', cue: 'Restful wind-down', weeklyTarget: 7, weeklyDone: 6 }
      ],
      goals: [
        { id: 'g1', title: 'Run a half marathon', category: 'Fitness', progress: 80, targetLabel: '21.1 km' },
        { id: 'g2', title: 'Save ₹4,00,000', category: 'Finance', progress: 62, targetLabel: '₹2,48,000 / ₹4,00,000' },
        { id: 'g3', title: 'Read every day', category: 'Reading', progress: 89, targetLabel: '325 / 365 days' },
        { id: 'g4', title: 'Launch a portfolio site', category: 'Career', progress: 50, targetLabel: 'Design & deploy' }
      ],
      fitness: {
        prs: {
          bench: 55,
          squat: 70,
          deadlift: 77.5
        },
        prevPrs: {},
        prNew: {},
        bodyweight: {
          pushups: 25,
          pullups: 8,
          plankSec: 90,
          prev: {},
          prNew: {}
        },
        targetWeight: 64,
        weights: [
          { date: '2027-01-05', kg: 71.2 },
          { date: '2027-02-01', kg: 69.8 },
          { date: '2027-03-01', kg: 68.5 },
          { date: '2027-04-01', kg: 67.1 },
          { date: '2027-05-01', kg: 66.0 },
          { date: '2027-06-01', kg: 65.2 }
        ],
        workoutsCount: 54,
        photos: [] // { id, date, label, dataUrl }
      },
      finance: {
        monthlyBudget: 60000,
        spentThisMonth: 47000,
        months: [
          { month: 'Jan', income: 95000, expenses: 52000 },
          { month: 'Feb', income: 95000, expenses: 49000 },
          { month: 'Mar', income: 98000, expenses: 51000 },
          { month: 'Apr', income: 98000, expenses: 46000 },
          { month: 'May', income: 102000, expenses: 48500 },
          { month: 'Jun', income: 102000, expenses: 47000 }
        ],
        transactions: [
          { id: 't1', date: '2027-06-14', title: 'Groceries & Produce', category: 'Food & Groceries', amount: 11200, type: 'expense' },
          { id: 't2', date: '2027-06-12', title: 'Rent & Electricity', category: 'Bills & Utilities', amount: 18500, type: 'expense' },
          { id: 't3', date: '2027-06-10', title: 'Running Shoes', category: 'Fitness', amount: 6800, type: 'expense' },
          { id: 't4', date: '2027-06-08', title: 'Metro & Cab', category: 'Transport', amount: 3500, type: 'expense' },
          { id: 't5', date: '2027-06-05', title: 'Summer Wardrobe', category: 'Shopping', amount: 4500, type: 'expense' },
          { id: 't6', date: '2027-06-03', title: 'Movie & Dinner', category: 'Entertainment', amount: 2500, type: 'expense' },
          { id: 't7', date: '2027-06-01', title: 'Monthly Salary', category: 'Salary', amount: 102000, type: 'income' },
          { id: 't8', date: '2027-05-15', title: 'Monthly Living & Bills', category: 'Bills & Utilities', amount: 28500, type: 'expense' },
          { id: 't9', date: '2027-05-09', title: 'Groceries & Dining', category: 'Food & Groceries', amount: 12000, type: 'expense' },
          { id: 't10', date: '2027-05-04', title: 'Gym & Supplements', category: 'Fitness', amount: 8000, type: 'expense' },
          { id: 't11', date: '2027-05-01', title: 'Monthly Salary', category: 'Salary', amount: 102000, type: 'income' },
          { id: 't12', date: '2027-04-12', title: 'Bills & Groceries', category: 'Food & Groceries', amount: 26000, type: 'expense' },
          { id: 't13', date: '2027-04-06', title: 'Weekend Trip & Shopping', category: 'Shopping', amount: 20000, type: 'expense' },
          { id: 't14', date: '2027-04-01', title: 'Monthly Salary', category: 'Salary', amount: 98000, type: 'income' },
          { id: 't15', date: '2027-03-10', title: 'Monthly Expenses', category: 'Bills & Utilities', amount: 51000, type: 'expense' },
          { id: 't16', date: '2027-03-01', title: 'Monthly Salary', category: 'Salary', amount: 98000, type: 'income' },
          { id: 't17', date: '2027-02-10', title: 'Monthly Expenses', category: 'Bills & Utilities', amount: 49000, type: 'expense' },
          { id: 't18', date: '2027-02-01', title: 'Monthly Salary', category: 'Salary', amount: 95000, type: 'income' },
          { id: 't19', date: '2027-01-10', title: 'Monthly Expenses', category: 'Bills & Utilities', amount: 52000, type: 'expense' },
          { id: 't20', date: '2027-01-01', title: 'Monthly Salary', category: 'Salary', amount: 95000, type: 'income' }
        ]
      },
      meetings: [
        { id: 'm1', date: '2027-01-01', time: '10:00 AM', title: '2027 Kickoff & Q1 Roadmap', notes: 'Review portfolio milestones & fitness split' },
        { id: 'm2', date: '2027-01-02', time: '04:30 PM', title: 'Design Portfolio Feedback', notes: 'Share hero section draft' }
      ],
      career: [
        {
          id: 'c1',
          title: 'Portfolio Case Studies',
          description: 'Document 3 end-to-end UX & engineering case studies for 2027.',
          category: 'Career',
          status: 'In Progress',
          progress: 60,
          hours: 18,
          targetHours: 30,
          targetDate: '2027-07-15',
          resources: [
            { id: 'r1', title: 'Writing Effective Case Studies', url: 'https://www.nngroup.com', type: 'Articles' }
          ]
        },
        {
          id: 'c2',
          title: 'System Design & Frontend Architecture',
          description: 'Component scalability, state patterns, caching, and performance.',
          category: 'System Design',
          status: 'Learning',
          progress: 48,
          hours: 24,
          targetHours: 50,
          targetDate: '2027-09-01',
          resources: [
            { id: 'r2', title: 'Patterns.dev Frontend Architecture', url: 'https://www.patterns.dev', type: 'Documentation' }
          ]
        }
      ],
      studyLogs: [
        { id: 'sl1', skillId: 'c2', date: '2027-01-01', minutes: 90, note: 'Reviewed state management & caching patterns' },
        { id: 'sl2', skillId: 'c1', date: '2027-01-01', minutes: 60, note: 'Outlined hero section & problem statement' }
      ],
      careerProjects: [
        {
          id: 'cp1',
          title: '2027 Life OS Web Planner',
          skillId: 'c2',
          description: 'Offline-first personal planner with interactive canvas ecosystems.',
          status: 'In Progress',
          url: ''
        }
      ],
      readingGoal: 12,
      books: [
        { id: 'b1', title: 'Atomic Habits', author: 'James Clear', pagesRead: 320, totalPages: 320, status: 'Completed', quote: 'You do not rise to the level of your goals. You fall to the level of your systems.' },
        { id: 'b2', title: 'Deep Work', author: 'Cal Newport', pagesRead: 164, totalPages: 296, status: 'Currently Reading', quote: 'Clarity about what matters provides clarity about what does not.' }
      ],
      journalEntries: [
        { id: 'j1', date: '2027-01-01', prompt: 'What made today special?', text: 'Started 2027 with clarity, a morning walk, and calm focus.' }
      ],
      memories: [
        { id: 'mem1', date: '2027-01-01', title: 'First sunrise walk of 2027', note: 'Cool morning breeze and a quiet park.' }
      ],
      dreams: [
        { id: 'd1', title: 'Cross the Half Marathon Finish Line', tag: 'Health' },
        { id: 'd2', title: 'Calm Minimalist Workspace', tag: 'Lifestyle' },
        { id: 'd3', title: 'Solo Coastal Trip', tag: 'Travel' }
      ],
      countdowns: [
        { id: 'cd1', title: 'Half Marathon Race Day', date: '2027-10-17' },
        { id: 'cd2', title: 'Portfolio Site Launch', date: '2027-08-01' }
      ],
      timeCapsules: [
        { id: 'tc1', title: 'To Me at the End of 2027', unlockDate: '2027-12-31', message: 'Remember how small daily rituals built this whole year.' }
      ],
      onePercent: [
        { id: 'op1', date: '2027-01-01', category: 'Lifestyle', text: 'Kept phone outside the bedroom before 10 PM.' }
      ],
      reflections: [
        { id: 'wr1', weekStart: '2027-01-01', week: 'Week 1 · 1 Jan – 7 Jan 2027', rating: 4, wins: 'Hit 7/7 wake up by 6 AM.', lesson: 'Prep running shoes the night before.', focus: 'Stay consistent on 3L water.' }
      ],
      timeline: [
        { id: 'lt1', date: '2027-01', title: 'Started 2027 Daily Planner', detail: 'Committed to 9 daily rituals and 1% better every day.' },
        { id: 'lt2', date: '2027-03', title: 'Completed First Book of 2027', detail: 'Finished Atomic Habits.' },
        { id: 'lt3', date: '2027-06', title: '50+ Workouts Milestone', detail: 'Bench 55kg · Squat 70kg · Deadlift 77.5kg.' }
      ],
      days: createSeedDays()
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.habits || !parsed.days) return createInitialState();
      if (!parsed.fitness) parsed.fitness = createInitialState().fitness;
      if (!parsed.fitness.prs) parsed.fitness.prs = { bench: 0, squat: 0, deadlift: 0 };
      if (!parsed.fitness.prevPrs) parsed.fitness.prevPrs = {};
      if (!parsed.fitness.prNew) parsed.fitness.prNew = {};
      if (!parsed.fitness.bodyweight) {
        parsed.fitness.bodyweight = { pushups: 0, pullups: 0, plankSec: 0, prev: {}, prNew: {} };
      }
      if (!parsed.fitness.bodyweight.prev) parsed.fitness.bodyweight.prev = {};
      if (!parsed.fitness.bodyweight.prNew) parsed.fitness.bodyweight.prNew = {};
      if (!Array.isArray(parsed.fitness.weights)) parsed.fitness.weights = [];
      if (!Array.isArray(parsed.fitness.photos)) parsed.fitness.photos = [];
      if (!Array.isArray(parsed.career)) parsed.career = [];
      if (!Array.isArray(parsed.studyLogs)) parsed.studyLogs = [];
      if (!Array.isArray(parsed.careerProjects)) parsed.careerProjects = [];
      if (typeof parsed.readingGoal !== 'number') parsed.readingGoal = 12;
      if (!Array.isArray(parsed.books)) parsed.books = [];
      if (!Array.isArray(parsed.journalEntries)) parsed.journalEntries = [];
      if (!Array.isArray(parsed.onePercent)) parsed.onePercent = [];
      if (!Array.isArray(parsed.reflections)) parsed.reflections = [];
      return parsed;
    } catch {
      return createInitialState();
    }
  }

  function saveState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function formatINR(num) {
    return '₹' + Number(num || 0).toLocaleString('en-IN');
  }

  window.PlannerData = {
    STORAGE_KEY,
    YEAR,
    THEME_PRESETS,
    NAV_GROUPS,
    createInitialState,
    loadState,
    saveState,
    formatINR
  };
})();
