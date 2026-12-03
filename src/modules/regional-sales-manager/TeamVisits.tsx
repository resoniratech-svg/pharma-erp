import { TeamVisitManager } from '../../components/visits/TeamVisitManager';

export default function TeamVisits() {
  return (
    <div className="p-6">
      <TeamVisitManager
        title="Team Field Visits (RSM)"
        subtitle="View live Doctor, Chemist, and Stockist visits across your regional ASMs/MRs and bulk-import via Excel."
        roleLabel="RSM"
      />
    </div>
  );
}
