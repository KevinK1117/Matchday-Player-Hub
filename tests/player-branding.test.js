import test from 'node:test';
import assert from 'node:assert/strict';
import {countryCode,countryLabel,scorerBranding,footballClub,profileSection,scorerTeam} from '../public/player-branding.js';
test('flags use nationality, not league or birthplace',()=>{
 assert.equal(countryCode('USA'),'us');assert.equal(countryCode('DEU'),'de');assert.equal(countryCode('France'),'fr');assert.equal(countryCode('England'),'gb-eng');
 assert.equal(countryCode('World'),null);assert.equal(countryLabel('DEU'),'Deutschland');
 const s=scorerBranding({name:'NHL',country:'USA / Kanada'},{nationality:'DEU'});
 assert.match(s,/\/de\.png/);assert.match(s,/\/us\.png/);assert.match(s,/\/ca\.png/);assert.match(s,/nhl\.png/);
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
