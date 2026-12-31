import { useEffect, useRef, useState } from 'react';
import type { ProgressDB } from './accountProgress';
import { liveQuery } from 'dexie';
import { ArrowLeft, ChevronLeft, ChevronRight, LockKeyhole, Droplets, Trees, Mountain, Sprout } from 'lucide-react';
import { changeWorld, readWorld, items, place, interact, resources, labels, flowerGrowthMs, growthCost, woodYield, stoneYield, unlockDays, type Kind, type Product, type Region, type World } from './world';
import './world.css';

const resourceTips = {
  dew: '每学5分钟得1滴',
  wood: '砍一棵树得5木材',
  stone: '敲一块岩石得3石材',
  seeds: '回收野花得2花种'
};
const products = Object.keys(items) as Product[];
const name = (kind: Kind) => kind === 'tree' ? '成熟树木' : kind === 'flowers' ? '野花' : items[kind].name;
function Art({ kind }: { kind: Kind }) {
  return <span aria-hidden="true" className={`lw-art lw-${kind}`}><i /><b /><em /></span>;
}
export default function LittleWorld({ back, progress }: { back: () => void; progress?: ProgressDB }) {
  const [world, setWorld] = useState<World>();
  const [region, setRegion] = useState<Region>(0);
  const [selected, setSelected] = useState('');
  const [product, setProduct] = useState<Product | null>(null);
  const [x, setX] = useState(50);
  const [message, setMessage] = useState('');
  const scene = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ pointer: number; origin: number; client: number; width: number } | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number } | null>(null);
  function controls(id: string, position: number) {
    const preview = id === 'preview';
    function positionAt(client: number) {
      const g = gesture.current!;
      return Math.min(95, Math.max(5, g.origin + (client - g.client) * 100 / g.width));
    }
    function savePosition(next: number) {
      if (preview) setX(next);
      else void changeWorld(w => {
        const obj = w.objects.find(o => o.id === id);
        if (obj && !obj.fixed) obj.x = next;
      }, progress).catch(() => setMessage('位置保存失败，请重试'));
    }
    return {
      onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
        if (e.button !== 0 || gesture.current || !scene.current?.clientWidth) return;
        gesture.current = { pointer: e.pointerId, origin: position, client: e.clientX, width: scene.current.clientWidth };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove(e: React.PointerEvent) {
        if (gesture.current?.pointer === e.pointerId) setDrag({ id, x: positionAt(e.clientX) });
      },
      onPointerUp(e: React.PointerEvent) {
        if (gesture.current?.pointer !== e.pointerId) return;
        if (Math.abs(e.clientX - gesture.current.client) >= 2) savePosition(positionAt(e.clientX));
        gesture.current = null;
        setDrag(null);
      },
      onLostPointerCapture() { gesture.current = null; setDrag(null); },
      onKeyDown(e: React.KeyboardEvent) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        savePosition(Math.min(95, Math.max(5, position + (e.key === 'ArrowLeft' ? -2 : 2))));
      }
    };
  }
  useEffect(() => {
    const failed = () => setMessage('无法读取休闲空间存档，请检查浏览器存储权限。');
    void changeWorld(() => {}, progress).catch(failed);
    const subscription = liveQuery(() => readWorld(progress)).subscribe({ next: setWorld, error: failed });
    return () => subscription.unsubscribe();
  }, [progress]);
  if (!world) return <p className="empty-state">{message || '正在打开草地…'}</p>;
  const locked = region === 1 && world.days < unlockDays;
  const object = world.objects.find(o => o.id === selected && o.region === region);
  function visit(next: Region) { setRegion(next); setProduct(null); setSelected(''); setMessage(''); }
  async function confirmPlacement() {
    if (!product) return;
    try {
      await changeWorld(w => place(w, product, region, x), progress);
      setMessage(`已放置${name(product)}`); setProduct(null);
    } catch (e) { setMessage((e as Error).message); }
  }
  const refund = resources.filter(r => items.house[r] > 0).map(r => items.house[r] + " " + labels[r]).join("、");
  async function collect() {
    if (!object) return;
    if (object.kind === 'house' && !window.confirm(`拆除这间小木屋？将返还${refund}。`)) return;
    try {
      await changeWorld(w => interact(w, object.id, object.kind), progress);
      setMessage(object.kind === 'flowers' ? '已回收野花，花种 +2' : object.kind === 'house' ? `小木屋已拆除，已返还${refund}` : object.kind === 'tree' ? `木材 +${woodYield}` : object.kind === 'rock' ? `石材 +${stoneYield}` : '树苗已长成大树');
      setSelected('');
    } catch (e) { setMessage((e as Error).message); }
  }
  return <section className="lw-page">
    <button className="text-button" onClick={back}><ArrowLeft size={16}/> 返回学习历程</button>
    <header className="lw-heading"><div><span className="eyebrow">LITTLE WORLD</span><h1>休闲空间</h1></div>
      <section className="lw-stock" aria-label="现有资源"><h2>现有资源</h2>
        <div className="lw-balances">{resources.map((r,i) => {
          const Icon = [Droplets,Trees,Mountain,Sprout][i];
          const balance = <><Icon size={16}/>{labels[r]} <strong>{world[r]}</strong></>;
          const tipId = `lw-tip-${r}`;
          return <div className="lw-resource" key={r}><button aria-describedby={tipId}>{balance}</button><small id={tipId} role="tooltip">{resourceTips[r]}</small></div>;
        })}</div></section></header>
    <div ref={scene} className={'lw-scene' + (locked ? ' lw-locked' : '')}>
      <div className="lw-sun"/><div className="lw-hills"/><div className="lw-ground"/>
      <h2>{region ? '林间空地' : '初始草地'}</h2>
      {world.objects.filter(o => o.region === region).map(o => <button key={o.id} aria-label={name(o.kind)} aria-pressed={selected === o.id} disabled={locked || !!product} className={'lw-object' + (o.fixed ? '' : ' lw-movable')} {...(!o.fixed ? controls(o.id, o.x) : {})} style={{ left: (drag?.id === o.id ? drag.x : o.x) + '%' }} onClick={() => { setSelected(o.id); setMessage(''); }}><Art kind={o.kind}/></button>)}
      {product && <button aria-label={'拖动' + name(product)} className="lw-object lw-preview lw-movable" {...controls('preview', x)} style={{left:(drag?.id === 'preview' ? drag.x : x)+'%'}}><Art kind={product}/></button>}
      {locked && <div className="lw-lock"><LockKeyhole/><strong>林间空地</strong><span>有效学习 {world.days} / {unlockDays} 天</span></div>}
    </div>
    <nav className="lw-nav"><button className="icon-button" disabled={!region} aria-label="上一块领地" onClick={() => visit(0)}><ChevronLeft/></button><span>{region + 1} / 2 块领地</span><button className="icon-button" disabled={!!region} aria-label="下一块领地" onClick={() => visit(1)}><ChevronRight/></button></nav>
    {object && !product && <div className="lw-actions"><strong>{name(object.kind)}</strong>{object.kind === 'sprout' && <span>还需学习 {Math.ceil((flowerGrowthMs - (object.growthMs ?? 0)) / 60000)} 分钟开花</span>}{['tree','rock','sapling','house','flowers'].includes(object.kind) && <button className="secondary-button" disabled={object.kind === 'sapling' && world.dew < growthCost} onClick={collect}>{object.kind === 'flowers' ? '回收 · 获得 2 花种' : object.kind === 'house' ? '拆除小木屋' : object.kind === 'tree' ? '砍伐' : object.kind === 'rock' ? '敲碎' : `催生 · ${growthCost} 露珠`}</button>}</div>}
    {product ? <div className="lw-actions"><span>拖动{name(product)}选择位置</span><button className="primary-button" onClick={confirmPlacement}>确认放置</button><button className="text-button" onClick={() => setProduct(null)}>取消</button></div> :
      !locked && <><h2>物品商店</h2><div className="lw-shop">{products.map(p => <button key={p} disabled={resources.some(r => world[r] < items[p][r])} onClick={() => { setProduct(p); setX(50); setSelected(''); setMessage(''); }}><Art kind={p}/><strong>{name(p)}</strong><small>{resources.filter(r => items[p][r]).map(r => items[p][r] + ' ' + labels[r]).join(' + ')}{p === 'sprout' && ' · 学习 2 小时开花'}</small></button>)}</div></>}
    <p role="status">{message}</p>
  </section>;
}
