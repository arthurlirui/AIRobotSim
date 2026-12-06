// Public entry point for the hexapod kinematics modules.
// Derived from mithi/hexapod (Apache-2.0): https://github.com/mithi/hexapod
// This file replaces the original index.js, which re-exported Plotly-specific
// helpers; the solvers themselves are bundled unmodified.

import VirtualHexapod from "./VirtualHexapod.js";
import solveInverseKinematics from "./solvers/ik/hexapodSolver.js";
import getWalkSequence from "./solvers/walkSequenceSolver.js";
import { POSITION_NAMES_LIST, POSITION_NAME_TO_ID_MAP, LEG_POINT_TYPES_LIST, ANGLE_NAMES_LIST } from "./constants.js";

export {
    VirtualHexapod,
    solveInverseKinematics,
    getWalkSequence,
    POSITION_NAMES_LIST,
    POSITION_NAME_TO_ID_MAP,
    LEG_POINT_TYPES_LIST,
    ANGLE_NAMES_LIST,
};
