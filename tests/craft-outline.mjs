import assert from 'node:assert/strict';
import {extractOutline} from '../src/renderer/craft/outline.mjs';
import G from '../src/renderer/public/craft/craft-geometry-v0.03.js';
const p=[[0,0],[60,0],[60,40],[0,40]],v=[],a=p.map(q=>[...q,0]),b=p.map(q=>[...q,30]);
for(let i=1;i<3;i++)v.push(a[0],a[i+1],a[i],b[0],b[i],b[i+1]);for(let i=0;i<4;i++){let j=(i+1)%4;v.push(a[i],a[j],b[j],a[i],b[j],b[i]);}
const d=extractOutline(v);assert.equal(d.height,30);assert.equal(d.width,60);assert.equal(d.depth,40);assert.throws(()=>extractOutline(v.slice(3)));assert.throws(()=>extractOutline(v.map(q=>q[2]?[q[0]*.8,q[1],q[2]]:q)));
for(const outline of [d.outline,[[0,0],[60,0],[60,40],[30,25],[0,40]],[[30,0],[38,15],[60,15],[43,27],[50,45],[30,34],[10,45],[17,27],[0,15],[22,15]]]){const l=G.buildPolygon({outline,outlineWidth:60,outlineDepth:Math.max(...outline.map(p=>p[1])),width:60,depth:40,height:30,tab:2,boxStyle:'Separate lid',lidDepth:10});assert.equal(l.templateId,'custom-outline');assert.ok(l.sheets.length);assert.ok(G.svg(l.sheets[0]).includes('<svg'));}
for(const t of G.decorativeTemplates)assert.ok(G.buildDecorative({},t.id).sheets.length);assert.ok(G.buildPolygon().sheets.length);console.log('Outline and Craft smoke tests passed');
