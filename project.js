const projectId = new URLSearchParams(location.search).get('id');
const projectMessage = document.getElementById('projectMessage');
const setText = (id, value) => { const node=document.getElementById(id); if(node) node.textContent=value; };
const displayStatus = value => value ? value.replaceAll('_',' ').replace(/\b\w/g, letter=>letter.toUpperCase()) : 'Not reported';
function addProjectMeta(label,value){if(!value)return;const row=document.createElement('div');const key=document.createElement('dt');const text=document.createElement('dd');key.textContent=label;text.textContent=value;row.append(key,text);document.getElementById('projectMeta').append(row);}
async function loadProject(){
  if(!projectId){setText('projectTitle','Choose a project from public results');setText('projectDescription','Each project page links to its public source and shows what is reported separately from what has been independently checked.');projectMessage.textContent='No project was selected.';return;}
  try{
    const response=await fetch('/api/results',{credentials:'same-origin'});if(!response.ok)throw new Error('Project details are temporarily unavailable.');
    const data=await response.json();const project=(data.reports||[]).find(item=>item.id===projectId&&item.type==='project');
    if(!project){setText('projectTitle','This project record is not public');setText('projectDescription','It may be under review, removed, or the link may be out of date. Public project pages show published records only.');projectMessage.textContent='Try the results page to see current public records.';return;}
    setText('projectTitle',project.title);document.title=`${project.title} · Cheki Kiongozi`;
    setText('projectLocation',[project.county,project.area,project.financialYear&&`FY ${project.financialYear}`].filter(Boolean).join(' · '));
    setText('projectDescription',project.detail||'No description was provided. Check the source document for the full record.');
    setText('projectStatusLabel',`${project.evidenceClass==='official_source'?'OFFICIAL SOURCE':'REPORTED'} · ${project.office}`);
    setText('paperStatus',displayStatus(project.projectStatus));
    setText('groundStatus',project.groundStatus&&project.groundStatus!=='not_reported'&&project.groundStatus!=='not_assessed'?`Recorded: ${displayStatus(project.groundStatus)}`:'No independent ground check published');
    addProjectMeta('Responsible office',project.office);addProjectMeta('Leader or responsible body',project.leader);addProjectMeta('Fund',project.fundName);addProjectMeta('Financial year',project.financialYear);addProjectMeta('Budget / amount',project.amountValue!==null&&project.amountValue!==undefined?`KES ${Number(project.amountValue).toLocaleString()} · ${(project.amountType||'amount').replaceAll('_',' ')}`:'Not stated in source');addProjectMeta('Contractor',project.contractor);addProjectMeta('Audit query',project.queryStatus?displayStatus(project.queryStatus):'Not reported');
    setText('sourceCitation',[project.sourceLabel,project.sourceLocator&&`Location in source: ${project.sourceLocator}`,project.reportPage&&`Auditor-General report page ${project.reportPage}`].filter(Boolean).join(' · ')||'Source citation not available.');
    const source=document.getElementById('sourceLink');if(project.sourceUrl){source.href=project.sourceUrl;source.hidden=false;}
    const card=document.getElementById('leaderCardLink');card.href=`scorecard.html?office=${encodeURIComponent(project.office)}&leader=${encodeURIComponent(project.leader)}`;
    const correctionLink=document.querySelector('.footer a[href^="response.html"]');if(correctionLink)correctionLink.href=`response.html?type=correction&report=${encodeURIComponent(project.id)}`;
  }catch(error){setText('projectTitle','We could not load this project');setText('projectDescription','Please try again in a moment, or return to public results.');projectMessage.textContent=error.message;}
}
loadProject();
