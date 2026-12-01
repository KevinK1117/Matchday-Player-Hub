import test from 'node:test';
import assert from 'node:assert/strict';
import {countryCode,countryLabel,birthCountryOf,birthCountryLine,scorerBranding,footballClub,profileSection,scorerTeam} from '../public/player-branding.js';
test('exactly one birthplace flag; never nationality or league country',()=>{
 assert.equal(countryCode('USA'),'us');assert.equal(countryCode('DEU'),'de');assert.equal(countryCode('France'),'fr');assert.equal(countryCode('England'),'gb-eng');
 assert.equal(countryCode('World'),null);assert.equal(countryLabel('DEU'),'Deutschland');
 const s=scorerBranding({name:'NHL',country:'USA / Kanada'},{nationality:'USA',birthCountry:'CAN'});
 assert.match(s,/\/ca\.png/);assert.doesNotMatch(s,/\/us\.png|USA \/ Kanada/);assert.match(s,/nhl\.png/);
 assert.equal((s.match(/brand-flag/g)||[]).length,1);
 const football={nationality:'France',birth:{country:'Spain'}};
 assert.equal(birthCountryOf(football),'Spain');assert.match(birthCountryLine(football),/\/es\.png/);assert.doesNotMatch(birthCountryLine(football),/\/fr\.png/);
 assert.match(birthCountryLine({nationality:'FRA'}),/Geburtsland nicht verfügbar/);
 assert.doesNotMatch(scorerBranding({name:'NHL',country:'USA / Kanada'},{nationality:'USA'}),/brand-flag|USA \/ Kanada/);
 assert.equal(birthCountryOf({birthCountry:'USA / Kanada'}),null);
});
test('current club uses latest transfer rather than national team or former club',()=>{
 const national={team:{id:1,name:'France'},league:{name:'World Cup',country:'World'},games:{appearences:10}};
 const madrid={team:{id:2,name:'Real Madrid',logo:'https://example.com/team.png'},league:{id:140,name:'La Liga',country:'Spain'},games:{appearences:8}};
 const ucl={...madrid,league:{id:2,name:'UEFA Champions League',country:'World'},games:{appearences:20}};
 const result=footballClub([national,ucl,madrid],[{date:'2024-07-01',to:madrid.team}],'France');
 assert.equal(result.team.id,2);assert.equal(result.league.id,140);
 assert.match(profileSection(madrid.team,madrid.league),/team\.png/);
 assert.equal(scorerTeam({teams:{home:{id:2,name:'Real Madrid'}}},{teamId:2}).id,2);
});

import {fillNhlBirthCountries,nhlBirthCountries} from '../lib/nhl-nationalities.js';
test('NHL bio feed and roster fallback use birth country only',async()=>{
 const previous=globalThis.fetch;
 globalThis.fetch=async()=>({ok:true,json:async()=>({data:[{playerId:1,nationalityCode:'USA',birthCountryCode:'CAN'},{playerId:2,nationalityCode:'DEU'}]})});
 try{
  const countries=await nhlBirthCountries('20992000');
  assert.equal(countries.get('1'),'CAN');assert.equal(countries.has('2'),false);
  const players=[{id:1,team:'ANA'},{id:2,team:'ANA'},{id:3,team:'ANA'}];
  const calls=[];
  await fillNhlBirthCountries(players,countries,async path=>{calls.push(path);return {forwards:[{id:2,birthCountry:'GER',nationality:'CAN'},{id:3,nationality:'USA'}]}});
  assert.deepEqual(calls,['/roster/ANA/current']);assert.deepEqual(players.map(p=>p.birthCountry),['CAN','GER',null]);
 }finally{globalThis.fetch=previous}
});
