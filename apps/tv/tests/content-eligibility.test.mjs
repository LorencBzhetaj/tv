import test from 'node:test';
import assert from 'node:assert/strict';
import {deviceEvidence,core,fixture,withSeries,context,now} from './content-fixtures.mjs';
const assess=(f,ctx=context())=>core.sourceDecision(f.data.PlaybackSource[0],f.data,new core.ProviderRegistry([f.provider],fixture(f.provider.id).data.RightsRecord,deviceEvidence(f)),ctx);
test('N1 rejects noncanonical sources even with matching representation evidence', () => {
  const urls = [
    ' HTTPS://MEDIA.EXAMPLE.ORG:443/a/../test.mp4 ',
    'https://media.example.org/a/%2e%2e/test.mp4',
    'https://media.example.org:443/test.mp4',
    'https://@media.example.org/test.mp4',
    'https://media.example.org/test.mp4?',
    'https://media.example.org/test.mp4#',
    'https://media.example.org\\test.mp4',
    'https://media.example.org',
  ];
  for (const url of urls) {
    const f = fixture();
    const source = f.data.PlaybackSource[0];
    source.url = url;
    f.data.SourceObservation[0].representationFingerprint = core.sourceFingerprint(source);
    assert.equal(core.validateRecord('PlaybackSource', source).ok, false, url);
    assert.ok(assess(f).reasons.includes('UNAPPROVED_ORIGIN'), url);
  }
  const f = fixture();
  f.data.PlaybackSource[0].url = 'https://media.example.org/replacement.mp4';
  assert.equal(core.validateRecord('PlaybackSource', f.data.PlaybackSource[0]).ok, true);
  assert.ok(assess(f).reasons.includes('MISSING_FRESH_OBSERVATION'));
});
test('CE test fixture eligibility keeps device-profile, individual test and current playback separate',()=>{
  const result=assess(fixture());assert.equal(result.eligible,true);assert.equal(result.states.samsungCompatibilityAssessed,true);assert.equal(result.states.individualPlaybackTested,false);assert.equal(result.states.currentlyPlaying,false);
  assert.equal(assess(fixture(),{...context(),testOnly:false}).eligible,false);
});
test('CE GLOBAL territory requires known country and intersects provider source and rights exclusions',()=>{
  for(const country of [null,'XX','ZZ','AA','al'])assert.equal(assess(fixture(),{...context(),country}).eligible,false);
  for(const mutate of [f=>f.provider.supportedTerritories=null,f=>f.data.RightsRecord[0].territories={worldwide:false,countries:['US'],excludedCountries:[]},f=>f.data.PlaybackSource[0].territoryPolicy={worldwide:true,countries:[],excludedCountries:['AL']}]){const f=fixture();mutate(f);assert.equal(assess(f).eligible,false);}
});
test('CE rights require evidence, correct provider, allowed uses, current review and no revocation',()=>{
  for(const mutate of [f=>f.data.RightsRecord=[],f=>f.data.RightsRecord[0].evidenceRef='',f=>f.data.RightsRecord[0].providerId='other',f=>f.data.RightsRecord[0].allowedUses=['metadata'],f=>f.data.RightsRecord[0].reviewDueAt=now,f=>f.data.RightsRecord[0].expiresAt=now,f=>f.data.RightsRecord[0].status='revoked',f=>f.data.RightsRecord[0].revocationRef='test:revoked']){const f=fixture();mutate(f);assert.equal(assess(f).eligible,false);}
});
test('CE untrusted time expired/future sources and explicit source/provider revocations fail closed',()=>{
  assert.equal(assess(fixture(),{...context(),trustedTime:false}).eligible,false);const f=fixture();f.data.PlaybackSource[0].expiresAt=now;assert.equal(assess(f).eligible,false);
  const fresh=fixture();assert.equal(assess(fresh,{...context(),revokedSourceIds:[fresh.data.PlaybackSource[0].id]}).eligible,false);assert.equal(assess(fresh,{...context(),revokedProviderIds:[fresh.provider.id]}).eligible,false);
});
test('CE reachable metadata alone cannot create playable status and errors produce reasons',()=>{
  const f=fixture();f.data.SourceObservation=[];const result=assess(f);assert.equal(result.eligible,false);assert.ok(result.reasons.includes('MISSING_FRESH_OBSERVATION'));assert.equal(result.states.metadataDiscovered,true);assert.equal(result.states.sourceReachable,false);
});
test('CE latest failure stale evidence unknown profile wrong origin and DRM each disable play',()=>{
  for(const mutate of [f=>f.data.SourceObservation[0].resolution='fail',f=>f.data.SourceObservation[0].observationExpiresAt=now,f=>f.data.SourceObservation[0].format='unknown',f=>f.data.SourceObservation[0].deviceProfileStatus='unknown',f=>f.data.PlaybackSource[0].url='https://other.example.org/file.mp4',f=>f.data.PlaybackSource[0].drmPolicy='requires-approval']){const f=fixture();mutate(f);assert.equal(assess(f).eligible,false);}
});
test('CE HLS playlist validation is distinct from MP4 and an individual PASS requires its own evidence',()=>{
  const f=fixture(),r=new core.ProviderRegistry([f.provider],f.data.RightsRecord,deviceEvidence(f));f.data.SourceObservation[1].playlist='unknown';assert.equal(core.sourceDecision(f.data.PlaybackSource[1],f.data,r,context()).eligible,false);
  f.data.SourceObservation[0].individualDeviceStatus='pass';assert.equal(core.validateRecord('SourceObservation',f.data.SourceObservation[0]).ok,false);f.data.SourceObservation[0].individualEvidenceRef='test:physical-fixture';assert.equal(assess(f).states.individualPlaybackTested,false);
});
test('CE source state transitions do not autoplay or turn failed observations into PASS',()=>{
  const f=fixture();f.data.SourceObservation[0].resolution='fail';assert.equal(assess(f).eligible,false);f.data.SourceObservation[0].resolution='pass';assert.equal(assess(f).eligible,true);assert.equal(assess(f).states.currentlyPlaying,false);
});

test('CE adapters cannot self-approve device compatibility or individual playback evidence',()=>{
  const f=fixture(),source=f.data.PlaybackSource[0],observation=f.data.SourceObservation[0];
  const noEvidence=new core.ProviderRegistry([f.provider],f.data.RightsRecord);
  assert.equal(core.sourceDecision(source,f.data,noEvidence,context()).eligible,false);
  const pinned=new core.ProviderRegistry([f.provider],f.data.RightsRecord,deviceEvidence(f));
  source.codecs=['unapproved-codec'];assert.equal(core.sourceDecision(source,f.data,pinned,context()).eligible,false);
  source.codecs=fixture().data.PlaybackSource[0].codecs;
  observation.individualDeviceStatus='pass';observation.individualEvidenceRef='test:individual';
  assert.equal(core.sourceDecision(source,f.data,pinned,context()).states.individualPlaybackTested,false);
  const individual={...deviceEvidence(f)[0],reference:'test:individual',sourceId:source.id};
  const trusted=new core.ProviderRegistry([f.provider],f.data.RightsRecord,[...deviceEvidence(f),individual]);
  assert.equal(core.sourceDecision(source,f.data,trusted,context()).states.individualPlaybackTested,true);
});
test('CE episode eligibility prunes season/series while retaining unrelated eligible channel',()=>{
  const f=withSeries(fixture()),r=new core.ProviderRegistry([f.provider],f.data.RightsRecord,deviceEvidence(f));f.data.SourceObservation[0].format='fail';const out=core.eligibleProjection(f.data,r,context());assert.equal(out.ContentItem.length,0);assert.equal(out.Series.length,0);assert.equal(out.Season.length,0);assert.equal(out.Episode.length,0);assert.equal(out.Channel.length,1);
});
test('CE EPG expiry and artwork publication restrictions do not disable valid channels',()=>{
  const f=fixture(),r=new core.ProviderRegistry([f.provider],f.data.RightsRecord,deviceEvidence(f));f.data.Programme[0].validUntil=now;f.data.Artwork[0].republication=false;const out=core.eligibleProjection(f.data,r,context());assert.equal(out.Programme.length,0);assert.equal(out.Channel.length,1);assert.equal(out.Artwork.length,0);assert.equal(out.Channel[0].logoArtworkId,null);
});
