(function(){
  const $ = (id)=>document.getElementById(id);
  const SESSION_USER_KEY = 'ofed_user_email';
  const SESSION_NAME_KEY = 'ofed_user_name';
  const ACCOUNTS_KEY = 'ofed_accounts_v1';

  function getAccounts(){
    try{ return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '{}'); }catch(e){ return {}; }
  }
  function setAccounts(obj){
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(obj));
  }
  function ensureSeedAccount(){
    const acc = getAccounts();
    if(!acc['admin@example.com']){
      acc['admin@example.com'] = {
        name:'Admin', country:'', org1:'', org2:'', email:'admin@example.com', password:'test1234'
      };
      setAccounts(acc);
    }
  }
  function isLoggedIn(){
    return !!sessionStorage.getItem(SESSION_USER_KEY);
  }
  function logout(){
    sessionStorage.removeItem(SESSION_USER_KEY);
    sessionStorage.removeItem(SESSION_NAME_KEY);
  }
  function currentName(){
    return sessionStorage.getItem(SESSION_NAME_KEY) || '';
  }

  function wireAuthUI(){
    const btn = $('authBtn');
    const loginLink = $('authBtnLink');
    const logoutLink = $('logoutLink');
    if(isLoggedIn()){
      if(btn) btn.textContent = 'Logout' + (currentName()?(' ('+currentName()+')'):'');
      if(loginLink) loginLink.href = '#logout';
      if(logoutLink) logoutLink.classList.remove('hidden');
    }else{
      if(btn) btn.textContent = 'Login/Sign up';
      if(loginLink) loginLink.href = 'login.html';
      if(logoutLink) logoutLink.classList.add('hidden');
    }

    function doLogout(e){
      if(e) e.preventDefault();
      logout();
      window.location.href = 'index.html';
    }

    if(loginLink){
      loginLink.addEventListener('click', (e)=>{
        if(isLoggedIn() && loginLink.getAttribute('href')==='#logout') doLogout(e);
      });
    }
    if(logoutLink){
      logoutLink.addEventListener('click', doLogout);
    }

    // show/hide protected nav
    document.querySelectorAll('[data-protected]')
      .forEach(el=>{ el.style.display = isLoggedIn() ? '' : 'none'; });

    // highlight current tab (make the active one teal)
    const current = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    document.querySelectorAll('.navrow a.tab').forEach(a=>{
      const href = (a.getAttribute('href') || '').toLowerCase();
      a.classList.toggle('active', href === current);
    });
  }

  function requireLogin(){
    if(!isLoggedIn()){
      window.location.href = 'login.html?next=' + encodeURIComponent(location.pathname.split('/').pop() || 'index.html');
    }
  }

  // ---- data helpers ----
  function uniq(arr){ return Array.from(new Set(arr)); }
  function sortNum(a,b){ return a-b; }

  function classifyStudy(study){
    const s = (study||'').toLowerCase();
    // inventory keywords
    const invKw = ['edgar','unfccc','national','gains','reas','report','inventory','cmip','meic','eccad','carbon monitor'];
    if(invKw.some(k=>s.includes(k))) return 'inventory';
    // inversion/top-down hints
    const inv2Kw = ['inverse','inversion','top-down','topdown','bayesian','flexpart','stilt','hysplit','observation'];
    if(inv2Kw.some(k=>s.includes(k))) return 'inversion';
    // default
    return 'unknown';
  }

  function buildOptions(select, values, prefer){
    select.innerHTML='';
    values.forEach(v=>{
      const o=document.createElement('option');
      o.value=v; o.textContent=v; select.appendChild(o);
    });
    if(prefer && values.includes(prefer)) select.value=prefer;
  }

  function plotTimeSeries(targetId, rows, title, xRange){
    // rows: {gas,region,study,year,value}
    const byStudy = {};
    for(const r of rows){
      (byStudy[r.study] = byStudy[r.study] || []).push(r);
    }
    const traces = Object.keys(byStudy).sort().map(study=>{
      const pts = byStudy[study].slice().sort((a,b)=>a.year-b.year);
      return {
        x: pts.map(p=>Number(p.year)),
        y: pts.map(p=>p.value),
        mode:'lines+markers',
        name: study,
        hovertemplate: '%{x}<br>%{y:.3g} Gg/yr<extra>'+study+'</extra>'
      };
    });

    // x-axis range: use provided range (yearStart/yearEnd) when available;
    // otherwise fall back to data-driven min/max.
    let x0 = null, x1 = null;
    if(Array.isArray(xRange) && xRange.length === 2){
      x0 = Number(xRange[0]);
      x1 = Number(xRange[1]);
    }
    if(!Number.isFinite(x0) || !Number.isFinite(x1)){
      const xs = rows.map(r=>Number(r.year)).filter(v=>Number.isFinite(v));
      x0 = xs.length ? Math.min(...xs) : 1980;
      x1 = xs.length ? Math.max(...xs) : 2025;
    }
    if(x0 > x1){ const tmp=x0; x0=x1; x1=tmp; }
    const span = Math.max(1, x1 - x0);
    const dtick = span <= 20 ? 1 : span <= 60 ? 5 : 10;

    const layout = {
      title: {text:title, font:{size:16}},
      margin:{l:60,r:20,t:50,b:50},
      xaxis:{title:'Year', range:[x0, x1], tickmode:'linear', dtick:dtick},
      yaxis:{title:'Emissions (Gg/yr)', rangemode:'tozero'},
      legend:{orientation:'h'}
    };
    Plotly.newPlot(targetId, traces, layout, {responsive:true, displaylogo:false});
  }

  function initExplorer(pageType){
    // pageType: inventory | inversion | other
    const data = (window.RECORDS || []).slice();

    let filtered = data;
    if(pageType==='other'){
      filtered = data.filter(d => ['CH4','N2O'].includes(d.gas));
    }else{
      filtered = data.filter(d => !['CH4','N2O'].includes(d.gas));
      filtered = filtered.filter(d => {
        const t = classifyStudy(d.study);
        if(pageType==='inventory') return t==='inventory' || t==='unknown';
        if(pageType==='inversion') return t==='inversion' || t==='unknown';
        return true;
      });
    }

    const gasSel = $('gasSelect');
    const regSel = $('regionSelect');
    const srcSel = $('sourceSelect');
    const y0Sel  = $('yearStartSelect');
    const y1Sel  = $('yearEndSelect');
    const metricSel = $('metricSelect');

    const gases = uniq(filtered.map(d=>d.gas)).sort();
    buildOptions(gasSel, gases, gases.includes('CFC-11')?'CFC-11':gases[0]);

    function refreshRegions(){
      const g = gasSel.value;
      const regs = uniq(filtered.filter(d=>d.gas===g).map(d=>d.region)).sort();
      buildOptions(regSel, regs, regs.includes('China')?'China':regs[0]);
    }

    function refreshSources(){
      const g = gasSel.value;
      const r = regSel.value;
      const srcs = uniq(filtered.filter(d=>d.gas===g && d.region===r).map(d=>d.study)).sort();
      buildOptions(srcSel, ['All sources', ...srcs], 'All sources');
    }

    function updatePlot(){
      const g = gasSel.value;
      const r = regSel.value;
      const s = srcSel.value;
      let rows = filtered.filter(d=>d.gas===g && d.region===r);
      if(s && s!=='All sources') rows = rows.filter(d=>d.study===s);

      // optional year window
      if(y0Sel && y1Sel){
        const y0 = parseInt(y0Sel.value, 10);
        const y1 = parseInt(y1Sel.value, 10);
        rows = rows.filter(d=>d.year>=y0 && d.year<=y1);
      }

      // optional metric switch (Total/Sector). If sector field exists, we filter; otherwise we stay on Total.
      if(metricSel && metricSel.value === 'Sector'){
        const hasSector = rows.some(d => d.sector !== undefined && d.sector !== null && String(d.sector).trim() !== '');
        if(!hasSector){
          metricSel.value = 'Total';
        }
      }
      const label = pageType==='inventory' ? 'Inventory emission' : pageType==='inversion' ? 'Inversion emission' : 'Other datasets';
      // drive x-axis range from selected year window (avoid Plotly default 0–yearEnd)
      let xr = null;
      if(y0Sel && y1Sel){
        const y0 = parseInt(y0Sel.value, 10);
        const y1 = parseInt(y1Sel.value, 10);
        xr = [y0, y1];
      }
      plotTimeSeries('chart', rows, label+': '+g+' · '+r, xr);
    }

    gasSel.addEventListener('change', ()=>{ refreshRegions(); refreshSources(); updatePlot(); });
    regSel.addEventListener('change', ()=>{ refreshSources(); updatePlot(); });
    srcSel.addEventListener('change', updatePlot);

    // optional year window controls
    function initYearWindow(){
      if(!y0Sel || !y1Sel) return;
      const years = uniq(filtered.map(d=>d.year)).sort(sortNum);
      buildOptions(y0Sel, years, years[0]);
      buildOptions(y1Sel, years, years[years.length-1]);
      // enforce y0 <= y1
      function clamp(){
        const y0 = parseInt(y0Sel.value,10);
        const y1 = parseInt(y1Sel.value,10);
        if(y0>y1) y1Sel.value = String(y0);
      }
      y0Sel.addEventListener('change', ()=>{ clamp(); updatePlot(); });
      y1Sel.addEventListener('change', ()=>{ clamp(); updatePlot(); });
    }

    // optional metric control
    if(metricSel){
      metricSel.addEventListener('change', updatePlot);
    }

    refreshRegions();
    refreshSources();
    initYearWindow();
    updatePlot();

    // download current filtered subset as CSV
    const dlBtn = $('downloadBtn');
    if(dlBtn){
      dlBtn.addEventListener('click', ()=>{
        const g = gasSel.value;
        const r = regSel.value;
        const s = srcSel.value;
        let rows = filtered.filter(d=>d.gas===g && d.region===r);
        if(s && s!=='All sources') rows = rows.filter(d=>d.study===s);
        rows = rows.slice().sort((a,b)=>a.year-b.year);

        const header = ['gas','region','study','year','value','lower','upper','unit'];
        const esc = (v)=>{
          if(v===null || v===undefined) return '';
          const t = String(v);
          if(/[\n\r\t,"]/.test(t)) return '"'+t.replace(/"/g,'""')+'"';
          return t;
        };
        const lines = [header.join(',')].concat(rows.map(r=>header.map(k=>esc(r[k])).join(',')));
        const blob = new Blob([lines.join('\n')], {type:'text/csv;charset=utf-8'});
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `OFED_${pageType}_${g}_${r}`.replace(/\s+/g,'_') + '.csv';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(()=>URL.revokeObjectURL(a.href), 2000);
      });
    }
  }

  function initLoginPage(){
    ensureSeedAccount();

    const params = new URLSearchParams(location.search);
    const next = params.get('next') || 'inventory.html';

    const loginForm = $('loginForm');
    const signupForm = $('signupForm');
    const showSignup = $('showSignup');
    const showLogin = $('showLogin');
    const loginBox = $('loginBox');
    const signupBox = $('signupBox');
    const err = $('errorBox');

    function setError(msg){
      if(!err) return;
      err.textContent = msg || '';
      err.classList.toggle('hidden', !msg);
    }

    showSignup.addEventListener('click', (e)=>{
      e.preventDefault();
      loginBox.classList.add('hidden');
      signupBox.classList.remove('hidden');
      setError('');
    });
    showLogin.addEventListener('click', (e)=>{
      e.preventDefault();
      signupBox.classList.add('hidden');
      loginBox.classList.remove('hidden');
      setError('');
    });

    loginForm.addEventListener('submit', (e)=>{
      e.preventDefault();
      setError('');
      const email = $('loginEmail').value.trim().toLowerCase();
      const pwd = $('loginPassword').value;
      const acc = getAccounts();
      if(acc[email] && acc[email].password === pwd){
        sessionStorage.setItem(SESSION_USER_KEY, email);
        sessionStorage.setItem(SESSION_NAME_KEY, acc[email].name || '');
        window.location.href = next;
      }else{
        setError('Incorrect email or password.');
      }
    });

    signupForm.addEventListener('submit', (e)=>{
      e.preventDefault();
      setError('');
      const name = $('suName').value.trim();
      const country = $('suCountry').value.trim();
      const org1 = $('suOrg1').value.trim();
      const org2 = $('suOrg2').value.trim();
      const email = $('suEmail').value.trim().toLowerCase();
      const pwd = $('suPassword').value;
      if(!name || !email || !pwd){
        setError('Please fill in required fields.');
        return;
      }
      const acc = getAccounts();
      if(acc[email]){
        setError('This email is already registered. Please log in.');
        return;
      }
      acc[email] = {name,country,org1,org2,email,password:pwd};
      setAccounts(acc);
      sessionStorage.setItem(SESSION_USER_KEY, email);
      sessionStorage.setItem(SESSION_NAME_KEY, name);
      window.location.href = next;
    });

    // show test account hint
    const hint = $('testHint');
    if(hint){
      hint.innerHTML = 'Test account: <b>admin@example.com</b> / <b>test1234</b>';
    }
  }

  // boot
  document.addEventListener('DOMContentLoaded', ()=>{
    wireAuthUI();

    const page = document.body.getAttribute('data-page');
    if(page==='inventory' || page==='inversion' || page==='other'){
      requireLogin();
    }

    if(page==='inventory' || page==='inversion' || page==='other'){
      // Plotly is required on these pages
      if(typeof Plotly === 'undefined'){
        const el = $('chart');
        if(el) el.innerHTML = '<div class="notice">Plotly failed to load. Please ensure you are online.</div>';
        return;
      }
      initExplorer(page);
    }

    if(page==='login'){
      initLoginPage();
    }
  });
})();
