import React from 'react';
import TeamVisitManager from '../components/TeamVisitManager';

const NSMTeamVisitsScreen = () => {
  return (
    <TeamVisitManager
      title="Team Field Visits (NSM)"
      subtitle="Live Doctor, Chemist & Stockist visits across your national team with Excel import/export."
      roleLabel="NSM"
      showBackButton={false}
    />
  );
};

export default NSMTeamVisitsScreen;
