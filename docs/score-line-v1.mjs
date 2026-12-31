/*
 * БАЛЛ РЫНКА: одно число из трёх направлений — для страницы. Решение о доле его не читает: правило смотрит на зоны направлений.
 * Направление — среднее голосующих семей, как у правила (балл семьи −2…+2, направление −100…+100); балл рынка — их среднее с
 * весами блоков из MODEL_POLICY_V1. Семьи — те, что голосуют в ревизии 4: запас на биржах в счёт не идёт.
 * Знак семьи в истории (score_days): «a» — −2, «e» — 0, «i» — +2, шаг 0,5; «-» — данных нет.
 */
import { MODEL_POLICY_V1 } from "./model-policy-v1.mjs";
const fin=x=>typeof x==="number"&&Number.isFinite(x);
export const SCORE_FAMILIES=Object.freeze({macro:["liquidity","conditions","stress"],demand:["etf","stablecoins","institutional"],cycle:["valuation","network","activity","miners","trend"]});
export const SCORE_NAMES=Object.freeze(Object.values(SCORE_FAMILIES).flat());
export const encodeScore=v=>fin(v)&&Math.abs(v)<=2&&Number.isInteger(v*2)?String.fromCharCode(101+v*2):"-";
export const decodeScore=c=>typeof c==="string"&&c.length===1&&c>="a"&&c<="i"?(c.charCodeAt(0)-101)/2:null;
export const blockScore=(block,score)=>{const v=SCORE_FAMILIES[block].map(score).filter(fin);return v.length?50*v.reduce((a,x)=>a+x,0)/v.length:null};
// Нет хотя бы одного направления — нет и общего балла: среднее по остальным выдало бы другое число за то же самое.
export const marketScore=blocks=>{let s=0;for(const b of Object.keys(SCORE_FAMILIES)){if(!fin(blocks?.[b]))return null;s+=blocks[b]*MODEL_POLICY_V1.blocks[b].strategicWeight/100}return s};
