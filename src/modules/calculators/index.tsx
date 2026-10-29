import { PageHeader, Tabs } from '../../components/ui'
import { usePersistentState } from '../../lib/storage'
import BalanceCalculator from './Balance'
import OeeCalculator from './Oee'
import StackCalculator from './Stack'
import TaktCalculator from './Takt'
import UnitConverter from './Units'
import { KEYS, sanitizeTab, type TabId } from './state'
import './calculators.css'

const TABS: { id: TabId; label: string }[] = [
  { id: 'takt', label: 'Takt & line rate' },
  { id: 'oee', label: 'OEE' },
  { id: 'stack', label: 'Tolerance stack-up' },
  { id: 'balance', label: 'Line balancing' },
  { id: 'units', label: 'Unit conversion' },
]

export default function CalculatorsPage() {
  const [stored, setTab] = usePersistentState<TabId>(KEYS.tab, 'takt')
  const tab = TABS.find((t) => t.id === sanitizeTab(stored)) ?? TABS[0]

  return (
    <div>
      <PageHeader title="Calculators" subtitle="Takt, OEE, tolerance stack-up, line balancing and unit conversion. Inputs are saved in this browser." />
      <Tabs label="Calculator" tabs={TABS} active={tab.id} onChange={setTab} />
      <div role="tabpanel" aria-label={tab.label}>
        {tab.id === 'takt' && <TaktCalculator />}
        {tab.id === 'oee' && <OeeCalculator />}
        {tab.id === 'stack' && <StackCalculator />}
        {tab.id === 'balance' && <BalanceCalculator />}
        {tab.id === 'units' && <UnitConverter />}
      </div>
    </div>
  )
}
