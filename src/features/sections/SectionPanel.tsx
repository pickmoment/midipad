import { useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { useStore } from 'zustand'
import {
  ChevronDown,
  Copy,
  Ellipsis,
  LayoutGrid,
  ListMusic,
  Pencil,
  Plus,
  Repeat2,
  X,
} from 'lucide-react'
import { barTicks, clamp, type Section } from '@/core/model'
import { endTick } from '@/core/project'
import { duplicateSection, moveSection, updateSection } from '@/core/sections'
import { clock, pause, seek, usePlayback } from '@/stores/playback'
import { notify } from '@/stores/editor'
import { useProject } from '@/stores/project'
import { Btn } from '@/shared/controls'
import { chooseSection, editSections, toggleSectionLoop, toggleSections } from './actions'
import { useActiveSection, useSections } from './state'
import { SectionDialog, type Mode } from './SectionDialog'
import { barRange } from './layout'
import styles from './Sections.module.css'

function Progress({ total }: { total: number }) {
  const position = useStore(clock, (t) => clamp(t / total, 0, 1))
  return <div className={styles.progress} style={{ width: position * 100 + '%' }} />
}

function Timeline({
  sections,
  active,
  total,
  bar,
  add,
  menu,
}: {
  sections: Section[]
  active?: Section
  total: number
  bar: number
  add: () => void
  menu: () => void
}) {
  const drag = useRef<{ x: number; moved: boolean; edge?: 'start' | 'end' } | null>(null)
  const [drop, setDrop] = useState<number>()
  const percent = (tick: number) => (tick / total) * 100 + '%'
  function move(e: PointerEvent<HTMLButtonElement>, from: number) {
    const start = drag.current
    if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    if (!start.moved && Math.abs(e.clientX - start.x) < 6) return
    start.moved = true
    const rect = e.currentTarget.parentElement!.getBoundingClientRect()
    const tick = ((e.clientX - rect.left) / rect.width) * total
    const target = sections.findIndex((s) => s.end > tick)
    const to = target < 0 ? sections.length - 1 : target
    const inside =
      e.clientX >= rect.left - 12 &&
      e.clientX <= rect.right + 12 &&
      e.clientY >= rect.top - 18 &&
      e.clientY <= rect.bottom + 18
    const dropping = e.type === 'pointerup'
    if (start.edge) {
      const section = sections[from]
      const left = start.edge === 'start'
      const min = left ? (sections[from - 1]?.end ?? 0) : section.start + 1
      const max = left ? section.end - 1 : (sections[from + 1]?.start ?? total)
      const snapped = Math.round(Math.round(tick / bar) * bar)
      const value = snapped < min || snapped > max ? undefined : snapped
      setDrop(inside && !dropping ? value : undefined)
      if (dropping && inside && value !== undefined && value !== section[start.edge]) {
        const change = left ? { start: value } : { end: value }
        editSections((p) => updateSection(p, section.id, change), section.id)
      }
      return
    }
    setDrop(
      !inside || dropping || to === from ? undefined : to < from ? sections[to].start : sections[to].end,
    )
    if (dropping && inside && to !== from) {
      const id = sections[from].id
      if (e.altKey) {
        const index = to < from ? to : to + 1
        editSections(
          (p) => {
            const copy = duplicateSection(p, id)
            return moveSection(copy, copy.sections![from + 1].id, index)
          },
          (p) => p.sections?.[index].id,
        )
      } else editSections((p) => moveSection(p, id, to), id)
    }
  }

  return (
    <div role="group" aria-label="곡 구성 타임라인" className={styles.timeline}>
      {sections.length === 0 ? (
        <button className={styles.empty} onClick={add}>
          <Plus size={14} /> 첫 구간 만들기
        </button>
      ) : (
        <button
          className={styles.gaps}
          title="빈 마디로 이동"
          aria-hidden="true"
          tabIndex={-1}
          onClick={(e) => {
            chooseSection()
            const rect = e.currentTarget.getBoundingClientRect()
            seek(Math.round(Math.floor((((e.clientX - rect.left) / rect.width) * total) / bar) * bar))
          }}
        />
      )}
      {sections.map((s, i) => {
        const range = barRange(s, bar)
        const label = s.name + ' · ' + range
        return (
          <button
            key={s.id}
            className={styles.section}
            style={
              {
                left: percent(s.start),
                width: percent(s.end - s.start),
                '--color': s.color,
              } as CSSProperties
            }
            title={label + ' · 두 번 클릭해 화면에 맞추기 · 드래그로 이동 · Alt + 드래그로 복제'}
            aria-label={label}
            aria-pressed={s === active}
            onClick={(e) => {
              if (!e.detail || !drag.current?.moved) chooseSection(s.id, e.detail === 2)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              if (s !== active) chooseSection(s.id)
              menu()
            }}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return
              const edge = e.target instanceof HTMLElement ? e.target.dataset.edge : undefined
              drag.current = {
                x: e.clientX,
                moved: false,
                edge: edge === 'start' || edge === 'end' ? edge : undefined,
              }
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => move(e, i)}
            onPointerUp={(e) => move(e, i)}
            onLostPointerCapture={() => setDrop(undefined)}
          >
            <b>{s.name}</b>
            <span>{range}</span>
            {s === active && (
              <>
                <div className={styles.edge} data-edge="start" title="구간 시작 마디 조절" />
                <div className={styles.edge} data-edge="end" title="구간 끝 마디 조절" />
              </>
            )}
          </button>
        )
      })}
      <Progress total={total} />
      {drop !== undefined && <div className={styles.drop} style={{ left: percent(drop) }} />}
    </div>
  )
}

export function SectionPanel() {
  const p = useProject((s) => s.project)
  const sections = p.sections ?? []
  const active = useActiveSection()
  const loop = useSections((s) => s.loop)
  const [mode, setMode] = useState<Mode>()
  const total = useMemo(() => endTick(p), [p])
  const bar = barTicks(p)
  function show(mode: Mode) {
    if (usePlayback.getState().recording) return notify('녹음을 마친 뒤 곡 구성을 편집하세요.')
    pause()
    setMode(mode)
  }
  return (
    <section className={styles.panel} aria-label="곡 구성">
      <div className={styles.tools} data-active={!!active}>
        <label className={styles.picker}>
          <select
            aria-label="구간 선택"
            value={active?.id ?? ''}
            disabled={!sections.length}
            onChange={(e) => chooseSection(e.target.value || undefined)}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <option value="">전체 곡 · {Math.round(total / bar)}마디</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {barRange(s, bar)}
              </option>
            ))}
          </select>
          {!!sections.length && <ChevronDown size={14} />}
        </label>
        {active && (
          <>
            <Btn icon={ListMusic} label="전체 곡" click={() => chooseSection()}>
              <span>전체 곡</span>
            </Btn>
            <Btn icon={Repeat2} label="구간 반복" on={loop} click={toggleSectionLoop}>
              <span>반복</span>
            </Btn>
            <Btn icon={Pencil} label="구간 편집" click={() => show('edit')}>
              <span>편집</span>
            </Btn>
            <Btn
              icon={Copy}
              label="구간 복제"
              click={() =>
                editSections(
                  (p) => duplicateSection(p, active.id),
                  (p) => p.sections?.[sections.indexOf(active) + 1]?.id,
                )
              }
            >
              <span>복제</span>
            </Btn>
            <Btn icon={Ellipsis} label="구간 메뉴" click={() => show('menu')} />
          </>
        )}
        <div className={styles.spacer} />
        <Btn icon={LayoutGrid} label="자동 구성" click={() => show('plan')}>
          <span>자동 구성</span>
        </Btn>
        <Btn icon={Plus} label="구간 추가" cls={styles.add} click={() => show('add')}>
          <span>구간 추가</span>
        </Btn>
        <Btn icon={X} label="곡 구성 닫기" click={toggleSections} />
      </div>
      <Timeline
        sections={sections}
        active={active}
        total={total}
        bar={bar}
        add={() => show('add')}
        menu={() => show('menu')}
      />
      {mode && (
        <SectionDialog
          key={mode}
          mode={mode}
          active={active}
          changeMode={setMode}
          close={() => setMode(undefined)}
        />
      )}
    </section>
  )
}
