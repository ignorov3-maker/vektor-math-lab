(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const roles = {student:'Ученик',parent:'Родитель',tutor:'Репетитор',teacher:'Учитель'};
  const num = n => Number(n || 0).toLocaleString('ru-RU');
  const fmt = new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',dateStyle:'short',timeStyle:'short'});
  const exactFmt = new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',dateStyle:'short',timeStyle:'medium'});
  const date = v => v && Number.isFinite(Date.parse(v)) ? fmt.format(new Date(v)) : '—';
  const exactDate = v => v && Number.isFinite(Date.parse(v)) ? exactFmt.format(new Date(v)) : '—';
  const day = v => String(v).slice(8,10)+'.'+String(v).slice(5,7);
  const download = (name, rows) => {
    const url=URL.createObjectURL(new Blob([window.VEKTOR_REPORT_EXPORT.csv(rows)],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };

  // Все данные выдаёт сервер только после авторизации администратора. Здесь исключительно отображение.
  function mount(root, fetchActivity, args) {
    let active=true, request=0, data, page=0, historyAccount=null, historyOffset=0;
    const cleanup=()=>{active=false;request++;};
    root.innerHTML='<div class="activity-card"><p role="status">Загрузка журнала входов…</p></div>';
    const load=async (account=null, offset=0, historyOnly=false) => {
      const ticket=++request;
      try {
        const result=await fetchActivity({...args,p_history_role:account?.role||null,p_history_id:account?.id||null,p_offset:offset});
        if(!active||ticket!==request)return;
        data=result;historyAccount=account;historyOffset=offset;
        if(historyOnly)renderHistory();else render();
      } catch(e) {
        if(!active||ticket!==request)return;
        if(historyOnly){const el=root.querySelector('#activity-history-status');if(el)el.textContent='Не удалось загрузить историю. Попробуйте ещё раз.';return;}
        root.innerHTML='<div class="activity-card"><h2>Активность аккаунтов</h2><p role="status">Журнал пока недоступен. Если обновление было только что опубликовано, администратору нужно применить миграцию admin_activity.sql.</p></div>';
      }
    };
    const tracked=()=>data.accounts||[];
    const kpi=(title,value,sub='')=>`<div class="activity-kpi"><span>${esc(title)}</span><strong>${num(value)}</strong>${sub?`<small>${esc(sub)}</small>`:''}</div>`;
    const pct=(a,b)=>b?Math.round(a*100/b)+'%':'—';
    const countRole=role=>tracked().filter(a=>a.role===role).reduce((s,a)=>({total:s.total+1,active:s.active+(a.login_count>0?1:0),logins:s.logins+Number(a.login_count)}),{total:0,active:0,logins:0});
    function render() {
      const series=data.daily||[],max=Math.max(1,...series.map(p=>Number(p.logins)));
      const metrikaId=Number(window.VEKTOR_CONFIG?.metrikaId);
      root.innerHTML=`<section class="activity-card activity-overview" aria-label="Активность аккаунтов">
        <div class="activity-heading"><div><h2>Активность аккаунтов</h2><p>Успешные входы за ${data.days} дн. · время московское (UTC+3)</p></div><div class="activity-actions no-print">${metrikaId>0?`<a class="activity-link" href="https://metrika.yandex.ru/stat/visor/?id=${metrikaId}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Вебвизор ↗</a><a class="activity-link activity-secondary" href="https://metrika.yandex.ru/dashboard?id=${metrikaId}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Метрика ↗</a>`:''}</div></div>
        <div class="activity-kpis">${kpi('Успешных входов',data.total_logins)}${kpi('Уникальных аккаунтов',data.logged_accounts,`${pct(data.logged_accounts,data.total_accounts)} от ${data.total_accounts} аккаунтов`)}${kpi('Входили в разные дни',data.returning_accounts)}${kpi('Не входили за период',data.total_accounts-data.logged_accounts)}${kpi('Учеников с учебными событиями',data.learning_students)}</div>
        <div class="activity-chart-title"><h3>Динамика входов</h3><span>Число успешных авторизаций в день</span></div>
        <div class="activity-chart" role="img" aria-label="Дневная динамика: ${num(data.total_logins)} входов за период">${series.map(p=>`<div class="activity-bar-slot" title="${esc(p.day)}: ${num(p.logins)} входов, ${num(p.accounts)} аккаунтов"><span class="activity-bar" style="height:${p.logins?Math.max(3,Number(p.logins)/max*100):0}%"></span></div>`).join('')}</div>
        <div class="activity-axis"><span>${series.length?day(series[0].day):'—'}</span><span>${series.length?day(series[series.length-1].day):'—'}</span></div>
        <div class="activity-role-grid">${Object.entries(roles).map(([role,label])=>{const s=countRole(role);return `<div class="activity-role"><span>${esc(label)}</span><b>${num(s.active)} / ${num(s.total)}</b><small>${num(s.logins)} входов</small></div>`;}).join('')}</div>
        <p class="activity-note">Вход — создание авторизованной сессии, не каждый визит на сайт. Повторное открытие сохранённой сессии не создаёт новый вход. Журнал хранится до 180 дней${data.audit_oldest?`; первая доступная запись: ${date(data.audit_oldest)}`:''}. Данные Вебвизора остаются в Яндекс Метрике и не связываются с логинами.</p>
      </section><section class="activity-card"><div class="activity-heading"><div><h2>Аккаунты и рейтинг входов</h2><p>Выберите аккаунт, чтобы открыть его хронологию входов.</p></div><button id="activity-csv" class="secondary no-print" type="button">CSV аккаунтов</button></div>
        <div class="activity-filters no-print"><label>Поиск<input id="activity-search" type="search" placeholder="Логин, класс или ID"></label><label>Роль<select id="activity-role"><option value="">Все</option>${Object.entries(roles).map(([r,v])=>`<option value="${r}">${v}</option>`).join('')}</select></label><label>Активность<select id="activity-state"><option value="">Все аккаунты</option><option value="yes">Входили</option><option value="no">Не входили</option><option value="learn">Есть учебные события</option></select></label><label>Сортировка<select id="activity-sort"><option value="count">По числу входов</option><option value="last">По последнему входу</option><option value="learn">По учебным событиям</option><option value="name">По логину</option></select></label></div>
        <div id="activity-ranking"></div></section><section class="activity-card" id="activity-history"></section>`;
      for(const id of ['activity-search','activity-role','activity-state','activity-sort'])root.querySelector('#'+id).addEventListener(id==='activity-search'?'input':'change',()=>{page=0;renderRanking();});
      root.querySelector('#activity-csv').onclick=()=>download('vektor-account-activity.csv',[['Роль','ID','Логин','Класс','Входы','Дней входа','Первый вход (МСК)','Последний вход (МСК)','Последний известный вход (МСК)','Учебные события','Дней занятий','Последнее учебное событие (МСК)'],...filtered().map(a=>[roles[a.role],a.id,a.login,a.class,a.login_count,a.login_days,date(a.first_login),date(a.last_login),date(a.last_known_login),a.event_count,a.learning_days,date(a.last_learning)])]);
      renderRanking();renderHistory();
    }
    function filtered() {
      const val=id=>root.querySelector('#activity-'+id).value;
      const q=val('search').trim().toLocaleLowerCase('ru'),role=val('role'),state=val('state'),sort=val('sort');
      const rows=tracked().filter(a=>(!role||a.role===role)&&(!q||`${a.login} ${a.class||''} #${a.id} ${roles[a.role]}`.toLocaleLowerCase('ru').includes(q))&&(!state||state==='yes'&&a.login_count>0||state==='no'&&a.login_count===0||state==='learn'&&a.event_count>0));
      const ts=v=>Date.parse(v)||0;
      return rows.sort((a,b)=>({count:()=>b.login_count-a.login_count||ts(b.last_login)-ts(a.last_login),last:()=>ts(b.last_known_login)-ts(a.last_known_login)||b.login_count-a.login_count,learn:()=>Number(b.event_count||0)-Number(a.event_count||0)||b.login_count-a.login_count,name:()=>a.login.localeCompare(b.login,'ru')}[sort]||(()=>0))()||a.id-b.id);
    }
    function renderRanking(){
      const rows=filtered(),size=25;page=Math.max(0,Math.min(page,Math.ceil(rows.length/size)-1));const current=rows.slice(page*size,(page+1)*size);
      const el=root.querySelector('#activity-ranking');
      el.innerHTML=`<p class="activity-result" role="status">${rows.length?`${page*size+1}–${page*size+current.length} из ${num(rows.length)}`:'Аккаунты не найдены'}</p><div class="activity-table-wrap"><table class="activity-table"><thead><tr><th>Аккаунт</th><th>Класс</th><th>Входы</th><th>Дней входа</th><th>Последний вход за период</th><th>Последний известный</th><th>Учебных событий</th><th>Последнее занятие</th><th class="no-print">История</th></tr></thead><tbody>${current.map((a,i)=>`<tr><td><strong>${esc(a.login)}</strong><small>${esc(roles[a.role])} · #${a.id}</small></td><td>${esc(a.class||'—')}</td><td class="activity-number"><b>${num(a.login_count)}</b></td><td>${num(a.login_days)}</td><td>${date(a.last_login)}</td><td>${date(a.last_known_login)}</td><td>${a.event_count==null?'—':num(a.event_count)}</td><td>${date(a.last_learning)}</td><td class="no-print"><button type="button" class="small secondary activity-detail" data-index="${i}" aria-label="История входов: ${esc(a.login)}">Открыть</button></td></tr>`).join('')}</tbody></table></div><div class="activity-pagination no-print"><button class="small secondary" id="activity-prev" ${page===0?'disabled':''}>Назад</button><button class="small secondary" id="activity-next" ${(page+1)*size>=rows.length?'disabled':''}>Далее</button></div>`;
      el.querySelector('#activity-prev').onclick=()=>{page--;renderRanking();};el.querySelector('#activity-next').onclick=()=>{page++;renderRanking();};
      for(const btn of el.querySelectorAll('.activity-detail'))btn.onclick=()=>{const account=current[Number(btn.dataset.index)];if(!account)return;selectHistory(account);};
    }
    function selectHistory(account,offset=0){
      const status=root.querySelector('#activity-history-status');if(status)status.textContent='Загрузка…';
      root.querySelector('#activity-history').scrollIntoView({block:'start',behavior:'smooth'});load(account,offset,true);
    }
    function renderHistory(){
      const h=root.querySelector('#activity-history'),logs=data.history||[],total=data.history_total||0;
      h.innerHTML=`<div class="activity-heading"><div><h2>${historyAccount?`История: ${esc(historyAccount.login)}`:'Последние успешные входы'}</h2><p>${historyAccount?`${esc(roles[historyAccount.role])} · #${historyAccount.id} · `:''}${total?`${historyOffset+1}–${historyOffset+logs.length} из ${num(total)}`:'Нет входов за выбранный период'}</p></div>${historyAccount?'<button id="activity-all-history" class="secondary no-print" type="button">Все аккаунты</button>':''}</div><p id="activity-history-status" role="status"></p><div class="activity-table-wrap"><table class="activity-table"><thead><tr><th>Дата и время (МСК)</th><th>Аккаунт</th><th>Роль</th><th>Класс</th></tr></thead><tbody>${logs.map(l=>`<tr><td>${exactDate(l.ts)}</td><td><b>${esc(l.login)}</b><small>#${l.id}</small></td><td>${esc(roles[l.role])}</td><td>${esc(l.class||'—')}</td></tr>`).join('')}</tbody></table></div><div class="activity-pagination no-print"><button type="button" class="small secondary" id="activity-history-prev" ${historyOffset===0?'disabled':''}>Назад</button><button type="button" class="small secondary" id="activity-history-next" ${historyOffset+logs.length>=total?'disabled':''}>Далее</button></div>`;
      h.querySelector('#activity-history-prev').onclick=()=>selectHistory(historyAccount,Math.max(0,historyOffset-100));
      h.querySelector('#activity-history-next').onclick=()=>selectHistory(historyAccount,historyOffset+100);
      if(historyAccount)h.querySelector('#activity-all-history').onclick=()=>selectHistory(null);
    }
    load();return cleanup;
  }
  window.VEKTOR_ADMIN_ACTIVITY={mount};
})();
