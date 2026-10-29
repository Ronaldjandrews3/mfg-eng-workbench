import { useState } from 'react'
import { PageHeader, Tabs } from '../../components/ui'
import { ActionsTab } from './ActionsTab'
import { EcnTab, type EcnView } from './EcnTab'
import { HandoverTab } from './HandoverTab'
import { useChangesStore } from './useChangesStore'
import './changes.css'

type TabId = 'ecn' | 'handover' | 'actions'
const TABS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: 'ecn', label: 'Change Notices' },
  { id: 'handover', label: 'Shift Handover' },
  { id: 'actions', label: 'Action Items' },
]

export default function ChangesPage() {
  const store = useChangesStore()
  const [tab, setTab] = useState<TabId>('ecn')
  const [ecnView, setEcnView] = useState<EcnView>({ kind: 'list' })

  return (
    <div className="stack changes-page">
      <div className="changes-no-print">
        <PageHeader title="Changes & Handover" subtitle="Engineering change notices, shift handover log and action items." />
        <Tabs
          label="Changes sections"
          tabs={TABS}
          active={tab}
          onChange={(id) => {
            setTab(id)
            if (id === 'ecn') setEcnView({ kind: 'list' })
          }}
        />
      </div>
      <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
        {tab === 'ecn' && <EcnTab store={store} view={ecnView} setView={setEcnView} />}
        {tab === 'handover' && <HandoverTab store={store} />}
        {tab === 'actions' && (
          <ActionsTab
            store={store}
            onOpenEcn={(number) => {
              const e = store.ecns.find((x) => x.number === number)
              if (!e) return
              setEcnView({ kind: 'detail', id: e.id })
              setTab('ecn')
            }}
          />
        )}
      </div>
    </div>
  )
}
