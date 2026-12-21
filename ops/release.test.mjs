import test from 'node:test';
import assert from 'node:assert/strict';
import {release} from './release.mjs';

const sha='a'.repeat(40);
const env={GITHUB_REF:'refs/heads/main',GITHUB_SHA:sha,APPROVED_SHA:sha,RENDER_SERVICE_ID:'srv-example',
  PRODUCTION_SERVICE_NAME:'api',VERCEL_PROJECT_ID:'prj_example',VERCEL_PROJECT_NAME:'web',VERCEL_TEAM_ID:'team',
  PRODUCTION_API_ORIGIN:'https://api.example.test',GITHUB_REPOSITORY:'fixture/roof',GITHUB_REPOSITORY_ID:'123',
  RENDER_TOKEN:'render',VERCEL_TOKEN:'vercel',GH_TOKEN:'github'};

function fixture(fault='') {
  const posts=[];
  const request=async (url,options)=>{
    const path=new URL(url).pathname;
    if(options.method==='POST') posts.push(JSON.parse(options.body));
    const ok=Response.json;
    if(path.endsWith('/commits/main'))return ok({sha});
    if(path.endsWith('/api.yml/runs'))return ok({workflow_runs:[{head_sha:sha,head_branch:'main',conclusion:fault==='ci'?'failure':'success'}]});
    if(path.endsWith('/backup.yml/runs')) return ok({workflow_runs:[{id:1,conclusion:'success',
      created_at:new Date(Date.now()-(fault==='stale'?27:1)*3600000).toISOString()}]});
    if(path.endsWith('/jobs'))return ok({jobs:[{name:'snapshot',conclusion:fault==='skipped'?'skipped':'success',
      steps:[{name:'Encrypt and verify a fresh snapshot',conclusion:'success'}]}]});
    if(path.endsWith('/srv-example'))return ok({branch:'main',name:'api',autoDeploy:'no',serviceDetails:{url:env.PRODUCTION_API_ORIGIN}});
    if(path.endsWith('/projects/prj_example'))return ok({id:'prj_example',name:'web',link:{repoId:123}});
    if(path.endsWith('/env'))return ok({envs:['API_BASE_URL','DASHBOARD_API_TOKEN','DASHBOARD_ACCESS_PASSWORD','DASHBOARD_ORGANISATION_ID','DASHBOARD_SESSION_SECRET']
      .map(key=>({key,target:[fault==='preview'?'preview':'production']}))});
    if(path.endsWith('/deploys'))return ok({id:'dep'});
    if(path.endsWith('/deploys/dep'))return ok({status:'live',commit:{id:fault==='revision'?'wrong':sha}});
    if(path.endsWith('/health/ready')){
      assert.equal(options.headers,undefined);
      return ok({status:fault==='db'?'offline':'ready'});
    }
    if(path.endsWith('/deployments'))return ok({id:'web'});
    if(path.endsWith('/deployments/web'))return ok({target:'production',readyState:'READY',meta:{githubCommitSha:sha}});
    throw Error('Unexpected request '+path);
  };
  return {posts,request};
}
test('unverified CI, stale or skipped backups, and preview-only configuration block all deployments',async()=>{
  for(const fault of ['ci','stale','skipped','preview']){
    const {posts,request}=fixture(fault);
    await assert.rejects(release(env,request),/CI must pass|Recent verified backup|Backup did not run|Missing production/);
    assert.deepEqual(posts,[]);
  }
});
test('unhealthy or mismatched API prevents the web deployment',async()=>{
  for(const fault of ['revision','db']){
    const {posts,request}=fixture(fault);
    await assert.rejects(release(env,request),/API not ready|revision mismatch/);
    assert.deepEqual(posts,[{commitId:sha}]);
  }
});
test('both targets use the same approved commit',async()=>{
  const {posts,request}=fixture();
  await release(env,request);
  assert.equal(posts.length,2);
  assert.equal(posts[0].commitId,sha);
  assert.equal(posts[1].gitSource.sha,sha);
});
