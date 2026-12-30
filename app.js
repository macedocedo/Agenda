const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const STORE = 'agenda-skate-v1';
let db = JSON.parse(localStorage.getItem(STORE) || '{"students":[],"lessons":[]}');
let shownMonth = new Date(); shownMonth.setDate(1);
const todayISO = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()+Math.random()));
const save = () => { localStorage.setItem(STORE, JSON.stringify(db)); render(); };
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const student = id => db.students.find(s=>s.id===id);
const fmtDate = d => d ? new Date(d+'T12:00:00').toLocaleDateString('pt-BR') : '';
const statusClass = s => s==='Não realizada'?'nao-realizada':s==='Reagendada'?'reagendada':s;
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2400)}
function showView(name){$$('.view').forEach(v=>v.classList.toggle('active',v.id===`view-${name}`));$$('.nav-link').forEach(b=>b.classList.toggle('active',b.dataset.view===name));$('#page-title').textContent=({dashboard:'Dashboard',agenda:'Agenda',students:'Alunos',lessons:'Controle de aulas'})[name];}
$$('.nav-link').forEach(b=>b.onclick=()=>showView(b.dataset.view));
$$('[data-go]').forEach(b=>b.onclick=()=>showView(b.dataset.go));
function table(headers,rows){if(!rows.length)return '<div class="empty">Nenhum registro por aqui ainda.</div>';return `<table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`}
function lessonRow(l){const s=student(l.studentId);return `<tr><td><span class="person">${esc(s?.name||'Aluno removido')}</span><span class="sub">${esc(l.location)}</span></td><td>${fmtDate(l.date)}<span class="sub">${esc(l.time)} · ${l.duration} min</span></td><td><span class="pill ${statusClass(l.status)}">${esc(l.status)}</span></td><td><div class="actions"><button class="small-btn" data-edit-lesson="${l.id}">Editar</button><button class="small-btn" data-whatsapp="${l.id}">WhatsApp</button></div></td></tr>`}
function bindLessonActions(){ $$('[data-edit-lesson]').forEach(b=>b.onclick=()=>openLesson(b.dataset.editLesson)); $$('[data-whatsapp]').forEach(b=>b.onclick=()=>sendWhatsApp(b.dataset.whatsapp)); }
function renderDashboard(){
 $('#stat-students').textContent=db.students.length;
 $('#stat-scheduled').textContent=db.lessons.filter(l=>l.status==='Agendada'&&l.date>=todayISO()).length;
 $('#stat-done').textContent=db.lessons.filter(l=>l.status==='Realizada').length;
 $('#stat-moved').textContent=db.lessons.filter(l=>l.status==='Reagendada').length;
 const upcoming=db.lessons.filter(l=>l.status==='Agendada'&&l.date>=todayISO()).sort(sortLessons).slice(0,6);
 $('#dashboard-upcoming').innerHTML=table(['Aluno','Data e horário','Local','Status'],upcoming.map(l=>{const s=student(l.studentId);return `<tr><td class="person">${esc(s?.name||'—')}</td><td>${fmtDate(l.date)}<span class="sub">${esc(l.time)}</span></td><td>${esc(l.location)}</td><td><span class="pill Agendada">Agendada</span></td></tr>`}));
 $('#dashboard-students').innerHTML=table(['Aluno','WhatsApp','Aulas realizadas','Agendadas'],db.students.map(s=>`<tr><td class="person">${esc(s.name)}</td><td>${esc(s.phone||'—')}</td><td>${db.lessons.filter(l=>l.studentId===s.id&&l.status==='Realizada').length}</td><td>${db.lessons.filter(l=>l.studentId===s.id&&l.status==='Agendada').length}</td></tr>`));
}
function sortLessons(a,b){return (a.date+a.time).localeCompare(b.date+b.time)}
function renderStudents(){
 $('#students-list').innerHTML=table(['Aluno','Contato','Idade','Aulas realizadas','Próximas aulas','Ações'],db.students.map(s=>{const done=db.lessons.filter(l=>l.studentId===s.id&&l.status==='Realizada').length, next=db.lessons.filter(l=>l.studentId===s.id&&l.status==='Agendada').length;return `<tr><td><span class="person">${esc(s.name)}</span><span class="sub">${esc(s.guardian||s.notes||'')}</span></td><td>${esc(s.phone||'—')}</td><td>${esc(s.age||'—')}</td><td><strong>${done}</strong></td><td>${next}</td><td><div class="actions"><button class="small-btn" data-edit-student="${s.id}">Editar</button><button class="small-btn" data-new-for="${s.id}">＋ Aula</button><button class="small-btn" data-delete-student="${s.id}">Excluir</button></div></td></tr>`}));
 $$('[data-edit-student]').forEach(b=>b.onclick=()=>openStudent(b.dataset.editStudent));
 $$('[data-new-for]').forEach(b=>b.onclick=()=>{openLesson();$('#lesson-student').value=b.dataset.newFor});
 $$('[data-delete-student]').forEach(b=>b.onclick=()=>{if(confirm('Excluir este aluno? O histórico de aulas será mantido.')){db.students=db.students.filter(s=>s.id!==b.dataset.deleteStudent);save()}});
}
function renderLessons(){
 const filter=$('#status-filter').value;
 const list=db.lessons.filter(l=>filter==='all'||l.status===filter).sort((a,b)=>sortLessons(b,a));
 $('#lessons-list').innerHTML=table(['Aluno / local','Data e horário','Status','Ações'],list.map(lessonRow));bindLessonActions();
}
function renderCalendar(){
 const y=shownMonth.getFullYear(),m=shownMonth.getMonth(),first=new Date(y,m,1),start=new Date(y,m,1-first.getDay()),label=shownMonth.toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
 $('#month-label').textContent=label.charAt(0).toUpperCase()+label.slice(1);
 const days=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
 let html='<div class="calendar-grid">'+days.map(d=>`<div class="weekday">${d}</div>`).join('');
 for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);const iso=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;const events=db.lessons.filter(l=>l.date===iso).sort(sortLessons);html+=`<div class="day ${d.getMonth()!==m?'other':''} ${iso===todayISO()?'today':''}" data-day="${iso}"><div class="day-num">${d.getDate()}</div>${events.slice(0,3).map(l=>`<div class="event ${statusClass(l.status)}" title="${esc(student(l.studentId)?.name||'')}">${esc(l.time)} ${esc(student(l.studentId)?.name||'Aluno')}</div>`).join('')}${events.length>3?`<small>+${events.length-3} aulas</small>`:''}</div>`}
 html+='</div>';$('#calendar').innerHTML=html;
 $$('.day').forEach(el=>el.onclick=()=>{openLesson();$('#lesson-date').value=el.dataset.day});
 const all=db.lessons.slice().sort((a,b)=>sortLessons(b,a));$('#agenda-list').innerHTML=table(['Aluno / local','Data e horário','Status','Ações'],all.map(lessonRow));bindLessonActions();
}

function addBulkSlot(date='',time='09:00'){
 const row=document.createElement('div');row.className='bulk-slot';
 row.innerHTML=`<label>Data<input type="date" class="bulk-date" required value="${date||todayISO()}"></label><label>Horário<input type="time" class="bulk-time" required value="${time}"></label><button type="button" class="remove-slot" title="Remover horário">×</button>`;
 row.querySelector('.remove-slot').onclick=()=>{if($('#bulk-slots').children.length>1)row.remove();else toast('Mantenha pelo menos um horário.')};
 $('#bulk-slots').appendChild(row);
}
function openBulk(){
 if(!db.students.length){toast('Cadastre um aluno antes de agendar.');return}
 fillStudentOptions();$('#bulk-student').value='';$('#bulk-location').value='';$('#bulk-slots').innerHTML='';
 addBulkSlot(todayISO(),'09:00');addBulkSlot(todayISO(),'10:30');
 $('#bulk-dialog').showModal();
}
$('#bulk-add').onclick=openBulk;
$('#add-slot').onclick=()=>addBulkSlot(todayISO(),'09:00');
$('#bulk-form').onsubmit=e=>{
 e.preventDefault();
 const studentId=$('#bulk-student').value,location=$('#bulk-location').value.trim();
 const slots=[...$('#bulk-slots').querySelectorAll('.bulk-slot')];
 if(!studentId||!location||!slots.length){toast('Preencha aluno, local e pelo menos um horário.');return}
 const newLessons=slots.map(row=>({
  id:uid(),studentId,date:row.querySelector('.bulk-date').value,
  time:row.querySelector('.bulk-time').value,duration:'60',
  status:'Agendada',location,notes:'',createdAt:new Date().toISOString()
 }));
 // Evita duplicidade exata do mesmo aluno, data e horário
 const duplicates=newLessons.filter(n=>db.lessons.some(l=>l.studentId===n.studentId&&l.date===n.date&&l.time===n.time));
 if(duplicates.length){toast('Há horário duplicado para este aluno. Revise as linhas.');return}
 db.lessons.push(...newLessons);$('#bulk-dialog').close();save();
 toast(`${newLessons.length} aula(s) agendada(s) com sucesso!`);
};

function render(){renderDashboard();renderStudents();renderLessons();renderCalendar()}
function fillStudentOptions(selected=''){const sel=$('#lesson-student');sel.innerHTML='<option value="">Selecione um aluno</option>'+db.students.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('');sel.value=selected}
function openStudent(id=''){const s=student(id);$('#student-form').reset();$('#student-id').value=s?.id||'';$('#student-dialog-title').textContent=s?'Editar aluno':'Novo aluno';if(s){$('#student-name').value=s.name;$('#student-phone').value=s.phone||'';$('#student-age').value=s.age||'';$('#student-guardian').value=s.guardian||'';$('#student-notes').value=s.notes||''}$('#student-dialog').showModal()}
function openLesson(id=''){const l=db.lessons.find(x=>x.id===id);$('#lesson-form').reset();$('#lesson-id').value=l?.id||'';$('#lesson-dialog-title').textContent=l?'Editar aula':'Nova aula';fillStudentOptions(l?.studentId||'');$('#lesson-date').value=l?.date||todayISO();$('#lesson-time').value=l?.time||'09:00';$('#lesson-duration').value=l?.duration||'60';$('#lesson-status').value=l?.status||'Agendada';$('#lesson-location').value=l?.location||'';$('#lesson-notes').value=l?.notes||'';$('#lesson-dialog').showModal()}
$('#student-form').onsubmit=e=>{e.preventDefault();const id=$('#student-id').value;const data={id:id||uid(),name:$('#student-name').value.trim(),phone:$('#student-phone').value.trim(),age:$('#student-age').value,guardian:$('#student-guardian').value.trim(),notes:$('#student-notes').value.trim()};if(id)db.students=db.students.map(s=>s.id===id?data:s);else db.students.push(data);$('#student-dialog').close();save();toast('Aluno salvo com sucesso!')};
$('#lesson-form').onsubmit=e=>{e.preventDefault();const id=$('#lesson-id').value,old=db.lessons.find(l=>l.id===id);const data={id:id||uid(),studentId:$('#lesson-student').value,date:$('#lesson-date').value,time:$('#lesson-time').value,duration:$('#lesson-duration').value,status:$('#lesson-status').value,location:$('#lesson-location').value.trim(),notes:$('#lesson-notes').value.trim(),createdAt:old?.createdAt||new Date().toISOString()};if(old&&old.date!==data.date&&data.status==='Agendada')data.status='Reagendada';if(id)db.lessons=db.lessons.map(l=>l.id===id?data:l);else db.lessons.push(data);$('#lesson-dialog').close();save();toast('Aula salva com sucesso!')};
function sendWhatsApp(id){const l=db.lessons.find(x=>x.id===id),s=student(l.studentId);if(!s?.phone){toast('Cadastre o WhatsApp do aluno primeiro.');return}const phone=s.phone.replace(/\D/g,'');const message=`Olá, ${s.name}! 🛹\\n\\nSua aula de skate está ${l.status.toLowerCase()}:\\n📅 ${fmtDate(l.date)}\\n⏰ ${l.time}\\n📍 ${l.location}\\n\\nNos vemos lá! 🤙`;window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`,'_blank','noopener')}
$('#quick-add').onclick=$('#agenda-add').onclick=()=>openLesson();
$('#add-student').onclick=()=>openStudent();
$('#prev-month').onclick=()=>{shownMonth.setMonth(shownMonth.getMonth()-1);renderCalendar()};
$('#next-month').onclick=()=>{shownMonth.setMonth(shownMonth.getMonth()+1);renderCalendar()};
$('#status-filter').onchange=renderLessons;
$$('[data-close]').forEach(b=>b.onclick=()=>$('#'+b.dataset.close).close());
render();
