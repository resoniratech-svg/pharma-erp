import React from 'react';
import TeamVisitManager from '../components/TeamVisitManager';

const RSMTeamVisitsScreen = () => {
  return (
    <TeamVisitManager
      title="Team Field Visits (RSM)"
      subtitle="Live Doctor, Chemist & Stockist visits across your regional ASMs & MRs with Excel import/export."
      roleLabel="RSM"
      showBackButton={true}
    />
  );
};

export default RSMTeamVisitsScreen;
