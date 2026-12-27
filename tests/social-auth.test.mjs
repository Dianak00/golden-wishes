import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDesktopClient,authorizationUrl,parseCallback,identifyYouTube,identifyInstagram,pkce,assertExpectedYouTube} from '../scripts/generator/social-auth.mjs';
test('desktop client only and fixed OAuth destination',()=>{
  const c=parseDesktopClient({installed:{client_id:'mock.apps.googleusercontent.com',client_secret:'secret'}});
  const u=new URL(authorizationUrl(c,'http://127.0.0.1:1234/oauth2callback','abc','verifier'));
  assert.equal(u.hostname,'accounts.google.com');
  assert.equal(u.searchParams.get('code_challenge'),pkce('verifier'));
  assert.equal(u.searchParams.get('access_type'),'offline');
  assert(!u.href.includes('secret'));
  assert.throws(()=>parseDesktopClient({web:c}));
});
test('callback rejects invalid state and path',()=>{
  assert.equal(parseCallback('/oauth2callback?state=wrong&code=x','right'),null);
  assert.equal(parseCallback('/other?state=right&code=x','right'),null);
  assert.deepEqual(parseCallback('/oauth2callback?state=right&code=x','right'),{code:'x'});
  assert.deepEqual(parseCallback('/oauth2callback?state=right&error=access_denied','right'),{denied:true});
});
test('Instagram verifies intended identity and does not place tokens in URLs',async()=>{
  const token='a'.repeat(40);
  const fetcher=async(u,o)=>{
    assert.equal(new URL(u).hostname,'graph.instagram.com');
    assert(!u.includes(token));assert.equal(o.headers.Authorization,'Bearer '+token);
    return new Response(JSON.stringify({user_id:'123',username:'golden_wishes'}));
  };
  assert.deepEqual(await identifyInstagram(token,'v25.0','golden_wishes',fetcher),{id:'123',username:'golden_wishes'});
  await assert.rejects(()=>identifyInstagram(token,'v25.0','other',fetcher),/mismatch/);
  await assert.rejects(()=>identifyInstagram(token,'https://evil.example','golden_wishes',fetcher),/version/);
});
test('YouTube identity requires exactly one channel',async()=>{
  const c={id:'UC'+'a'.repeat(22),snippet:{title:'Golden Wishes'}};
  const fetcher=async(u,o)=>{
    assert.equal(new URL(u).hostname,'www.googleapis.com');
    assert.equal(o.headers.Authorization,'Bearer mock');
    assert(!u.includes('mock'));
    return new Response(JSON.stringify({items:[c]}));
  };
  assert.deepEqual(await identifyYouTube('mock',fetcher),{id:c.id,title:'Golden Wishes'});
  await assert.rejects(()=>identifyYouTube('mock',async()=>new Response(JSON.stringify({items:[c,c]}))),/exactly one/);
});

test('Google errors expose only allowlisted reasons and stage, not provider messages or secrets',async()=>{
  const body={error:{message:'SECRET_MARKER',status:'PERMISSION_DENIED',errors:[{reason:'accessNotConfigured'},{reason:'PRIVATE_MARKER'}],details:[{reason:'SERVICE_DISABLED',metadata:{consumer:'SECRET_MARKER'}}]}};
  await assert.rejects(()=>identifyYouTube('TOKEN_MARKER',async()=>new Response(JSON.stringify(body),{status:403})),e=>{
    assert.match(e.message,/YouTube channel verification failed \(HTTP 403; SERVICE_DISABLED, accessNotConfigured, PERMISSION_DENIED\)/);
    assert.match(e.message,/Enable YouTube Data API v3/);
    assert.doesNotMatch(e.message,/SECRET_MARKER|PRIVATE_MARKER|TOKEN_MARKER/);
    return true;
  });
});

test('distinguishes zero, unknown response and ambiguous channels without saving',async()=>{
  const response=d=>async()=>new Response(JSON.stringify(d));
  await assert.rejects(()=>identifyYouTube('mock',response({items:[]})),/0 owned channels/);
  await assert.rejects(()=>identifyYouTube('mock',response({pageInfo:{totalResults:0}})),/0 owned channels/);
  await assert.rejects(()=>identifyYouTube('mock',response({unexpected:'PRIVATE_MARKER'})),e=>/unexpected channel-list/.test(e.message)&&!e.message.includes('PRIVATE_MARKER'));
  const c={id:'UC'+'a'.repeat(22),snippet:{title:'Golden Wishes'}};
  await assert.rejects(()=>identifyYouTube('mock',response({items:[c],pageInfo:{totalResults:2}})),/multiple or paginated channels.*Golden Wishes/);
});

test('exact expected YouTube channel ID is mandatory and wrong account is refused',()=>{
  const good='UC'+'a'.repeat(22),bad='UC'+'b'.repeat(22);
  const account={id:good,title:'Golden Wishes'};
  assert.equal(assertExpectedYouTube(account,good),account);
  assert.throws(()=>assertExpectedYouTube(account,bad),/Wrong YouTube channel/);
  assert.throws(()=>assertExpectedYouTube(account,''),/exact Golden Wishes channel ID/);
});
