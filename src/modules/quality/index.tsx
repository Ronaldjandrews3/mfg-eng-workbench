import { PageHeader, Tabs } from '../../components/ui'
import { usePersistentState } from '../../lib/storage'
import EightDTab from './EightDTab'
import FishboneTab from './FishboneTab'
import { KEYS } from './logic'
import PfmeaTab from './PfmeaTab'
import WhysTab from './WhysTab'
import './quality.css'

const TABS = [
  { id: 'pfmea', label: 'PFMEA' },
  { id: 'whys', label: '5 Whys' },
  { id: 'fishbone', label: 'Fishbone' },
  { id: '8d', label: '8D Reports' },
] as const
type TabId = (typeof TABS)[number]['id']

export default function QualityPage() {
  const [stored, setTab] = usePersistentState<string>(KEYS.tab, 'pfmea')
  const tab: TabId = TABS.some((t) => t.id === stored) ? (stored as TabId) : 'pfmea'
  return (
    <div className="stack q-root">
      <PageHeader title="PFMEA & Root Cause" subtitle="Risk-rank failure modes with AIAG-VDA Action Priority and work problems to root cause." />
      <div>
        <Tabs tabs={TABS} active={tab} onChange={setTab} label="Quality tools" />
        <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
          {tab === 'pfmea' && <PfmeaTab />}
          {tab === 'whys' && <WhysTab />}
          {tab === 'fishbone' && <FishboneTab />}
          {tab === '8d' && <EightDTab />}
        </div>
      </div>
    </div>
  )
}
