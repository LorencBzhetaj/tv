import type { CatalogData, Decision, EvaluationContext, PlaybackSource, RightsRecord, SourceObservation, Territory, Use } from './model.js';
import { ProviderRegistry } from './registry.js';
import { dataKinds, isCountry, timestamp, validateCatalog } from './validation.js';
import { sourceFingerprint } from './fingerprint.js';

export function territoryAllowed(policy:Territory|null,country:string|null):boolean {
  if(!policy||!isCountry(country)||policy.excludedCountries.includes(country))return false;
  return policy.worldwide||policy.countries.includes(country);
}
export function rightsDecision(rights:RightsRecord|undefined,providerId:string,uses:readonly Use[],context:EvaluationContext):Decision {
  const reasons:string[]=[];
  if(!context.trustedTime||!timestamp(context.now))reasons.push('UNTRUSTED_TIME');
  if(!rights)return {eligible:false,reasons:[...reasons,'MISSING_RIGHTS']};
  if(rights.providerId!==providerId||rights.provenance.providerId!==providerId||rights.status!=='approved'||!rights.evidenceRef||rights.revocationRef)reasons.push('RIGHTS_NOT_APPROVED');
  if(!context.testOnly&&rights.provenance.testOnly)reasons.push('TEST_ONLY_EVIDENCE');
  const now=Date.parse(context.now);
  if(Date.parse(rights.startsAt)>now||Date.parse(rights.expiresAt)<=now||Date.parse(rights.reviewDueAt)<=now)reasons.push('RIGHTS_EXPIRED');
  if(!uses.every(use=>rights.allowedUses.includes(use)))reasons.push('USE_NOT_GRANTED');
  if(!territoryAllowed(rights.territories,context.country))reasons.push('TERRITORY_DENIED');
  return {eligible:reasons.length===0,reasons};
}
export interface Playability extends Decision {
  states:{metadataDiscovered:boolean;authorizationVerified:boolean;territoryApproved:boolean;sourceReachable:boolean;playlistValidated:boolean;mediaFormatValidated:boolean;samsungCompatibilityAssessed:boolean;individualPlaybackTested:boolean;currentlyPlaying:boolean};
}
export function sourceDecision(source:PlaybackSource,data:CatalogData,registry:ProviderRegistry,context:EvaluationContext,session?:{sourceId:string;state:'playing'|'paused'|'stopped';physicalEvidenceRef:string|null}):Playability {
  const p=registry.get(source.providerId),now=Date.parse(context.now),reasons=registry.reasons(source.providerId,context);
  const rights=data.RightsRecord.find(r=>r.id===source.rightsRecordId);
  const rd=rightsDecision(rights,source.providerId,['playback','media-url'],context);reasons.push(...rd.reasons);
  const pinned=!!p?.rightsRecordIds.includes(source.rightsRecordId)&&registry.rightsMatch(rights);
  const trustedSource=source.provenance.providerId===source.providerId&&(context.testOnly||!source.provenance.testOnly);
  if(!pinned)reasons.push('UNREGISTERED_RIGHTS');
  if(!trustedSource)reasons.push('UNTRUSTED_PROVENANCE');
  if(!territoryAllowed(p?.supportedTerritories??null,context.country)||!territoryAllowed(source.territoryPolicy,context.country))reasons.push('TERRITORY_DENIED');
  if(context.revokedSourceIds.includes(source.id))reasons.push('SOURCE_REVOKED');
  if(Date.parse(source.expiresAt)<=now||Date.parse(source.resolvedAt)>now)reasons.push('SOURCE_EXPIRED');
  if(!registry.permits(source.providerId,source.url,'media'))reasons.push('UNAPPROVED_ORIGIN');
  if(source.authPolicy!=='none'||source.drmPolicy!=='none')reasons.push('AUTH_DRM_GATE');
  const observations=data.SourceObservation.filter(o=>o.sourceId===source.id&&o.provenance.providerId===source.providerId).sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt));
  const observation:SourceObservation|undefined=observations[0];
  const ambiguous=!!observation&&observations.filter(o=>Date.parse(o.observedAt)===Date.parse(observation.observedAt)).length>1;
  if(ambiguous)reasons.push('AMBIGUOUS_OBSERVATION');
  const bound=!!observation&&observation.representationFingerprint===sourceFingerprint(source)&&Date.parse(observation.observedAt)>=Date.parse(source.resolvedAt);
  const fresh=!!observation&&bound&&!ambiguous&&Date.parse(observation.observedAt)<=now&&Date.parse(observation.observationExpiresAt)>now&&(context.testOnly||!observation.provenance.testOnly);
  if(!fresh)reasons.push('MISSING_FRESH_OBSERVATION');
  const reachable=fresh&&observation.resolution==='pass',playlist=fresh&&(source.format==='mp4'||observation.playlist==='pass'),format=fresh&&observation.format==='pass';
  const profile=fresh&&observation.deviceProfileStatus==='pass'&&!!observation.deviceProfileEvidenceRef&&observation.deviceProfileEvidenceRef===source.capabilityEvidenceRef&&registry.deviceEvidence(source,context,observation.deviceProfileEvidenceRef);
  if(!reachable)reasons.push('SOURCE_NOT_REACHABLE');if(!playlist)reasons.push('PLAYLIST_NOT_VALIDATED');if(!format)reasons.push('FORMAT_NOT_VALIDATED');if(!profile)reasons.push('DEVICE_PROFILE_NOT_VALIDATED');
  const individual=fresh&&observation.individualDeviceStatus==='pass'&&registry.deviceEvidence(source,context,observation.individualEvidenceRef,true);
  const metadata=!!(source.contentItemId?data.ContentItem.find(c=>c.id===source.contentItemId):data.Channel.find(c=>c.id===source.channelId));
  if(!metadata)reasons.push('MISSING_METADATA');
  const authorization=rd.eligible&&pinned&&trustedSource&&registry.reasons(source.providerId,context).length===0&&!context.revokedSourceIds.includes(source.id)&&source.authPolicy==='none'&&source.drmPolicy==='none'&&registry.permits(source.providerId,source.url,'media')&&Date.parse(source.resolvedAt)<=now&&Date.parse(source.expiresAt)>now;
  const states={metadataDiscovered:metadata,authorizationVerified:authorization,territoryApproved:territoryAllowed(rights?.territories??null,context.country)&&territoryAllowed(p?.supportedTerritories??null,context.country)&&territoryAllowed(source.territoryPolicy,context.country),sourceReachable:reachable,playlistValidated:playlist,mediaFormatValidated:format,samsungCompatibilityAssessed:profile,individualPlaybackTested:individual,currentlyPlaying:!!session&&session.sourceId===source.id&&session.state==='playing'&&!!session.physicalEvidenceRef};
  return {eligible:reasons.length===0,reasons:[...new Set(reasons)],states};
}
export function eligibleProjection(data:CatalogData,registry:ProviderRegistry,context:EvaluationContext):CatalogData {
  function permitted(providerId:string,use:'metadata'|'epg'):boolean {
    const provider=registry.get(providerId);
    return !!provider&&!registry.reasons(providerId,context).length&&territoryAllowed(provider.supportedTerritories,context.country)&&provider.rightsRecordIds.some(id=>{
      const grant=data.RightsRecord.find(r=>r.id===id);
      return registry.rightsMatch(grant)&&rightsDecision(grant,providerId,[use],context).eligible;
    });
  }
  // Shared publication/read projection: surviving playback never grants metadata or EPG rights.
  const out=structuredClone(data);out.PlaybackSource=out.PlaybackSource.filter(s=>sourceDecision(s,data,registry,context).eligible);
  const sources=new Set(out.PlaybackSource.map(s=>s.id));
  out.ContentItem=out.ContentItem.filter(c=>c.providerIds.length>0&&c.providerIds.every(id=>permitted(id,'metadata'))&&permitted(c.provenance.providerId,'metadata')).map(c=>({...c,sourceIds:c.sourceIds.filter(id=>sources.has(id))})).filter(c=>c.sourceIds.length>0);
  out.Channel=out.Channel.filter(c=>permitted(c.provenance.providerId,'metadata')).map(c=>({...c,sourceIds:c.sourceIds.filter(id=>sources.has(id))})).filter(c=>c.sourceIds.length>0);
  out.Series=out.Series.filter(s=>permitted(s.provenance.providerId,'metadata'));
  out.Season=out.Season.filter(s=>permitted(s.provenance.providerId,'metadata')&&out.Series.some(series=>series.id===s.seriesId));
  out.Episode=out.Episode.filter(e=>permitted(e.provenance.providerId,'metadata')&&out.Season.some(s=>s.id===e.seasonId)&&out.ContentItem.some(c=>c.id===e.contentItemId));
  out.ContentItem=out.ContentItem.filter(c=>c.kind!=='episode'||out.Episode.some(e=>e.contentItemId===c.id));
  out.Season=out.Season.map(s=>({...s,episodeIds:s.episodeIds.filter(id=>out.Episode.some(e=>e.id===id))})).filter(s=>s.episodeIds.length>0);
  out.Series=out.Series.map(s=>({...s,seasonIds:s.seasonIds.filter(id=>out.Season.some(season=>season.id===id))})).filter(s=>s.seasonIds.length>0);
  out.PlaybackSource=out.PlaybackSource.filter(s=>s.contentItemId?out.ContentItem.some(c=>c.id===s.contentItemId):out.Channel.some(c=>c.id===s.channelId));
  out.SourceObservation=out.SourceObservation.filter(o=>out.PlaybackSource.some(s=>s.id===o.sourceId));
  out.Programme=out.Programme.filter(p=>permitted(p.provenance.providerId,'epg')&&out.Channel.some(c=>c.id===p.channelId)&&Date.parse(p.validUntil)>Date.parse(context.now)&&Date.parse(p.endsAtUTC)>Date.parse(context.now)&&Date.parse(p.startsAtUTC)<Date.parse(context.now)+172800000);
  // exportedPath is schema-valid but deliberately ineligible for publication;
  // local delivery requires a separately approved asset/path policy. URL checks stay mandatory.
  out.Artwork=out.Artwork.filter(a=>territoryAllowed(registry.get(a.providerId)?.supportedTerritories??null,context.country)&&registry.reasons(a.providerId,context).length===0&&registry.permits(a.providerId,a.url??'','artwork')&&a.republication&&Date.parse(a.expiresAt)>Date.parse(context.now)&&registry.rightsMatch(data.RightsRecord.find(r=>r.id===a.rightsRecordId))&&rightsDecision(data.RightsRecord.find(r=>r.id===a.rightsRecordId),a.providerId,['artwork'],context).eligible);
  const art=new Set(out.Artwork.map(a=>a.id));out.ContentItem=out.ContentItem.map(c=>({...c,artworkIds:c.artworkIds.filter(id=>art.has(id))}));out.Series=out.Series.map(s=>({...s,artworkIds:s.artworkIds.filter(id=>art.has(id))}));out.Channel=out.Channel.map(c=>({...c,logoArtworkId:c.logoArtworkId&&art.has(c.logoArtworkId)?c.logoArtworkId:null}));
  // Explicit narrow grant revocations are policy tombstones, not playable grants.
  out.RightsRecord=out.RightsRecord.filter(r=>registry.rightsMatch(r)&&(r.status==='revoked'||!registry.reasons(r.providerId,context).length&&rightsDecision(r,r.providerId,[],context).eligible));
  for(const kind of dataKinds)out[kind].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const checked=validateCatalog(out);if(!checked.ok)throw new Error(checked.reasons.join(','));return checked.value;
}
