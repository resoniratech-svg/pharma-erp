import { TeamVisitManager } from '../../components/visits/TeamVisitManager';

export default function TeamVisits() {
  return (
    <div className="p-6">
      <TeamVisitManager
        title="Team Field Visits (NSM)"
        subtitle="View live Doctor, Chemist, and Stockist visits across your national sales team and bulk-import via Excel."
        roleLabel="NSM"
      />
    </div>
  );
}
