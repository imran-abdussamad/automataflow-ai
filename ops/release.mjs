import {setTimeout as pause} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

function check(value,message){
  if(!value) throw new Error(message);
}

export async function release(env,request=fetch,wait=pause,clock=Date.now) {
  function required(name) {
    check(env[name],'Missing '+name);
    return env[name];
  }
  const sha=required('GITHUB_SHA');
  check(required('GITHUB_REF')==='refs/heads/main' && required('APPROVED_SHA')===sha &&
    /^[a-f0-9]{40}$/.test(sha),'Release must match main');
  const service=required('RENDER_SERVICE_ID');
  check(service!=='srv-dcij4j6gekts73f7k690' && /^srv-[a-z0-9]+$/.test(service),'Dedicated production service required');
  const project=encodeURIComponent(required('VERCEL_PROJECT_ID'));
  const team=encodeURIComponent(required('VERCEL_TEAM_ID'));
  const api=new URL(required('PRODUCTION_API_ORIGIN'));
  check(api.protocol==='https:' && api.origin===env.PRODUCTION_API_ORIGIN &&
    api.hostname!=='automataflow-staging-api.onrender.com','Dedicated API origin required');
  const render='https://api.render.com/v1/services/'+service;
  const vercel='https://api.vercel.com';
  const repo='https://api.github.com/repos/'+required('GITHUB_REPOSITORY');
  const repoId=required('GITHUB_REPOSITORY_ID');
  const token=new Map([['api.render.com',required('RENDER_TOKEN')],['api.vercel.com',required('VERCEL_TOKEN')],
    ['api.github.com',required('GH_TOKEN')]]);
  async function call(url,data) {
    const key=token.get(new URL(url).hostname);
    check(key,'Unexpected host');
    const result=await request(url,{headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,redirect:'error',signal:AbortSignal.timeout(20000)});
    check(result.ok,new URL(url).hostname+' HTTP '+result.status);
    return result.json();
  }
  async function waitUntil(probe) {
    for(let attempt=0;attempt<90;attempt++){
      if(await probe()) return;
      await wait(10000);
    }
    throw new Error('Deployment timed out. Inspect before retrying.');
  }
  const main=await call(repo+'/commits/main');
  check(main.sha===sha,'Main changed');
  const tests=await call(repo+'/actions/workflows/api.yml/runs?event=push&head_sha='+sha);
  const latest=tests.workflow_runs[0];
  check(latest?.conclusion==='success' && latest.head_sha===sha && latest.head_branch==='main','CI must pass for this revision');
  const backups=await call(repo+'/actions/workflows/backup.yml/runs?branch=main&per_page=1');
  const snapshot=backups.workflow_runs[0];
  const age=clock()-Date.parse(snapshot?.created_at);
  check(snapshot?.conclusion==='success' && age>=0 && age<=26*3600000,'Recent verified backup required');
  const jobs=await call(repo+'/actions/runs/'+snapshot.id+'/jobs');
  check(jobs.jobs.some(j=>j.name==='snapshot' && j.conclusion==='success' &&
    j.steps?.some(s=>s.name==='Encrypt and verify a fresh snapshot' && s.conclusion==='success')),'Backup did not run');
  const target=await call(render);
  check(target.branch==='main' && target.serviceDetails?.url===api.origin &&
    target.name===required('PRODUCTION_SERVICE_NAME') && target.autoDeploy==='no','Wrong Render target or auto deploy enabled');
  const query='?teamId='+team;
  const settings=await call(vercel+'/v9/projects/'+project+query);
  check(settings.id===env.VERCEL_PROJECT_ID && settings.name===required('VERCEL_PROJECT_NAME') &&
    String(settings.link?.repoId)===repoId,'Wrong Vercel project');
  const vars=await call(vercel+'/v10/projects/'+project+'/env'+query+'&decrypt=false');
  for(const key of ['API_BASE_URL','DASHBOARD_API_TOKEN','DASHBOARD_ACCESS_PASSWORD','DASHBOARD_ORGANISATION_ID','DASHBOARD_SESSION_SECRET']){
    check(vars.envs.some(v=>v.key===key && v.target?.includes('production')),'Missing production '+key);
  }
  const deploy=await call(render+'/deploys',{commitId:sha});
  check(deploy.id,'Missing deployment ID');
  await waitUntil(async()=>{
    const d=await call(render+'/deploys/'+encodeURIComponent(deploy.id));
    check(!/failed|canceled|deactivated/.test(d.status),'Render deployment stopped');
    if(d.status!=='live') return false;
    check(d.commit?.id===sha,'Render revision mismatch');
    return true;
  });
  const ready=await request(api.origin+'/api/v1/health/ready',{redirect:'error',signal:AbortSignal.timeout(15000)});
  check(ready.ok && (await ready.json()).status==='ready','API not ready');
  check((await call(repo+'/commits/main')).sha===sha,'Main changed after API release');
  const web=await call(vercel+'/v13/deployments'+query,{name:settings.name,project:settings.id,target:'production',
    gitSource:{type:'github',repoId,ref:'main',sha}});
  check(web.id,'Missing Vercel deployment ID');
  await waitUntil(async()=>{
    const d=await call(vercel+'/v13/deployments/'+encodeURIComponent(web.id)+query);
    check(!['ERROR','CANCELED'].includes(d.readyState),'Vercel deployment stopped');
    if(d.readyState!=='READY') return false;
    check(d.meta?.githubCommitSha===sha && d.target==='production','Vercel revision mismatch');
    return true;
  });
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  await release(process.env);
  console.log('Both services report the approved SHA. Check operator login and diagnostics.');
}
