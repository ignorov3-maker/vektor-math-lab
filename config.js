// Подключение к Supabase. Supabase → Project Settings → API:
//   supabaseUrl — «Project URL», supabaseKey — ключ «anon public» (он публичный, его можно хранить здесь).
// Секретный ключ service_role сюда НИКОГДА не вставлять.
// Пусто — сайт работает без входа, прогресс в браузере (или через PHP в api/, если он есть).
window.VEKTOR_CONFIG = {
  maintenance: false, // true — работа локально, очередь прогресса досылается после переключения
  metrikaId: '114309274', // номер счётчика Яндекс Метрики (только цифры); пусто — Метрика выключена
  supabaseUrl: 'https://vektorstudy.ru',
  supabaseKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk1MjU4MjU2LCJleHAiOjIxMTA2MTgyNTZ9.6j0goiCOrC1Xs4tEUlE493nIfZOMAcImBs6vxd1_qbs',
};
