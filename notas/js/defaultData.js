/**
 * UniNotas — Default Initial Data (migrated faithfully from the user's Excel workbook)
 * Global + Q1 + Q2 + Q3 + Extra Credits + Compensation & Recovery rules
 * + Difficulty colors (migrated from Excel Q3 highlights) & Finals color palette
 */
(function (global) {
  'use strict';

  function getDefaultFinalsColors() {
    return {
      achieved: '#10b981',     // Ya aprobada / conseguida
      compensable: '#8b5cf6',  // Ya compensable
      easy: '#22c55e',         // Fácil (<= easyMax)
      medium: '#f59e0b',       // Media (<= mediumMax)
      hard: '#f97316',         // Difícil (<= hardMax)
      veryHard: '#ef4444',     // Muy difícil (> hardMax)
      impossible: '#991b1b',   // Imposible (> 10)
      easyMax: 4.0,
      mediumMax: 6.5,
      hardMax: 8.5
    };
  }

  var SUBJECT_COLOR_PRESETS = [
    { id: 'none', label: 'Sin color', color: null },
    { id: 'very_easy', label: 'Muy fácil / Encaminada', color: '#10b981' },
    { id: 'easy', label: 'Asequible', color: '#84cc16' },
    { id: 'medium', label: 'Media', color: '#f59e0b' },
    { id: 'hard', label: 'Difícil', color: '#f97316' },
    { id: 'very_hard', label: 'Muy difícil / Crítica', color: '#ef4444' },
    { id: 'purple', label: 'Morado', color: '#8b5cf6' },
    { id: 'blue', label: 'Azul', color: '#3b82f6' }
  ];

  var FINALS_COLOR_PRESETS = [
    {
      name: 'Semáforo (Clásico)',
      colors: {
        achieved: '#10b981', compensable: '#8b5cf6',
        easy: '#22c55e', medium: '#f59e0b', hard: '#f97316', veryHard: '#ef4444', impossible: '#991b1b'
      }
    },
    {
      name: 'Pastel Suave',
      colors: {
        achieved: '#34d399', compensable: '#a78bfa',
        easy: '#4ade80', medium: '#fbbf24', hard: '#fb923c', veryHard: '#f87171', impossible: '#be123c'
      }
    },
    {
      name: 'Océano y Coral',
      colors: {
        achieved: '#0d9488', compensable: '#6366f1',
        easy: '#06b6d4', medium: '#3b82f6', hard: '#f59e0b', veryHard: '#f43f5e', impossible: '#881337'
      }
    },
    {
      name: 'Alto Contraste',
      colors: {
        achieved: '#059669', compensable: '#7c3aed',
        easy: '#16a34a', medium: '#ca8a04', hard: '#ea580c', veryHard: '#dc2626', impossible: '#450a0a'
      }
    }
  ];

  var SUBJECT_CATEGORIES = [
    { value: 'obligatoria', label: 'Obligatoria', short: 'Oblig.' },
    { value: 'optativa', label: 'Optativa', short: 'Opt.' },
    { value: 'proyecto', label: 'Proyecto', short: 'Proy.' }
  ];

  function node(id, name, opts) {
    return Object.assign({
      id: id,
      name: name,
      weight: 0,
      isBonus: false,
      isFinal: false,
      score: null,
      isExpected: false,
      recoveryScore: null,
      hasRecovery: false,
      liftRule: null,
      calcMode: 'weighted',
      averageEmptyAsZero: false,
      children: []
    }, opts || {});
  }

  function getDefaultData() {
    return {
      version: 3,
      settings: {
        degreeName: 'Grado Universitario',
        totalCredits: 240,
        passGrade: 5.0,
        compMinGrade: 4.0,
        includeLastQuarterInGPA: false,
        phase1MaxComp: 2,
        phase2MaxCompLow: 2,
        phase2MaxCompHigh: 3,
        phase2HighThreshold: 5.5,
        finalsColors: getDefaultFinalsColors()
      },
      extraCredits: [
        { id: 'ec_1', name: 'Carrera Semana Cultural 2026', credits: 0.5 }
      ],
      quarters: [
        {
          id: 'q1',
          name: 'Q1',
          phase: 1,
          subjects: [
            {
              id: 'q1_fisica1',
              name: 'Fisica I',
              credits: 6,
              enrollments: 1,
              compensated: false,
              difficultyColor: null,
              bonusPoints: 0.15,
              bonusActive: true,
              bonusLabel: 'Bonus extra (+0.15)',
              calcMode: 'weighted',
              items: [
                node('q1_f1_lab', 'Laboratori', {
                  weight: 10,
                  calcMode: 'weighted',
                  children: [
                    node('q1_f1_lab_ex', 'Examen', { weight: 30, score: 8.6 }),
                    node('q1_f1_lab_pr', 'Practicas', {
                      weight: 49,
                      calcMode: 'average',
                      children: [
                        node('q1_f1_lab_p1', 'P1', { score: 9.8 }),
                        node('q1_f1_lab_p2', 'P2', { score: 10 }),
                        node('q1_f1_lab_p3', 'P3', { score: 8.5 }),
                        node('q1_f1_lab_p4', 'P4', { score: 10 }),
                        node('q1_f1_lab_p5', 'P5', { score: 9.5 })
                      ]
                    }),
                    node('q1_f1_lab_inf', 'Informe', { weight: 21, score: 9 })
                  ]
                }),
                node('q1_f1_parc', 'Parcial', { weight: 35, score: 4.81 }),
                node('q1_f1_fin', 'Final', { weight: 40, score: 5.45, isFinal: true }),
                node('q1_f1_cont', 'Continua', {
                  weight: 15,
                  calcMode: 'weighted',
                  children: [
                    node('q1_f1_c_o1', 'Online 1', { weight: 10, score: 9 }),
                    node('q1_f1_c_c1', 'Control 1', { weight: 40, score: 3.75 }),
                    node('q1_f1_c_o2', 'Online 2', { weight: 10, score: 10 }),
                    node('q1_f1_c_c2', 'Control 2', { weight: 40, score: 6.25 })
                  ]
                })
              ]
            },
            {
              id: 'q1_calcul1',
              name: 'Calcul I',
              credits: 6,
              enrollments: 1,
              compensated: true,
              difficultyColor: null,
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q1_c1_parc', 'Parcial', { weight: 25, score: 7 }),
                node('q1_c1_fin', 'Final', { weight: 50, score: 2.5, isFinal: true }),
                node('q1_c1_ct1', 'Control 1', { weight: 12.5, score: 8 }),
                node('q1_c1_ct2', 'Control 2', { weight: 12.5, score: 1.5 })
              ]
            },
            {
              id: 'q1_algebra',
              name: 'Algebra',
              credits: 6,
              enrollments: 1,
              compensated: false,
              difficultyColor: null,
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q1_alg_ct1', 'Control 1', { weight: 12.5, score: 8.75 }),
                node('q1_alg_ct2', 'Control 2', { weight: 12.5, score: 8 }),
                node('q1_alg_parc', 'Parcial', { weight: 25, score: 8.5 }),
                node('q1_alg_fin', 'Final', { weight: 50, score: 6, isFinal: true })
              ]
            },
            {
              id: 'q1_informatica',
              name: 'Informatica',
              credits: 6,
              enrollments: 1,
              compensated: false,
              difficultyColor: null,
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q1_inf_parc', 'Parcial', { weight: 20, score: 9.1 }),
                node('q1_inf_fin', 'Final', { weight: 30, score: 8, isFinal: true }),
                node('q1_inf_ct1', 'Control 1', { weight: 10, score: 10 }),
                node('q1_inf_ct2', 'Control 2', { weight: 10, score: 10 }),
                node('q1_inf_prob', 'Problemes', { weight: 10, score: 7.3 }),
                node('q1_inf_proj', 'Projecte', { weight: 20, score: 6.4 })
              ]
            },
            {
              id: 'q1_empresa',
              name: 'Empresa',
              credits: 6,
              enrollments: 1,
              compensated: false,
              difficultyColor: null,
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q1_emp_pla', "Pla d'empresa", { weight: 20, score: 8 }),
                node('q1_emp_prob', 'Problemes', { weight: 20, score: 9.5 }),
                node('q1_emp_parc', 'Parcial', { weight: 25, score: 8.75 }),
                node('q1_emp_fin', 'Final', { weight: 35, score: 8.25, isFinal: true })
              ]
            }
          ]
        },
        {
          id: 'q2',
          name: 'Q2',
          phase: 1,
          subjects: [
            {
              id: 'q2_calcul2',
              name: 'Calcul II',
              credits: 6,
              enrollments: 1,
              compensated: false,
              difficultyColor: null,
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q2_c2_ct1', 'Control 1', { weight: 12.5, score: 9 }),
                node('q2_c2_parc', 'Parcial', {
                  weight: 25,
                  score: 4.25,
                  liftRule: { sourceNodeId: 'q2_c2_fin', triggerMin: 5, liftTo: 5 }
                }),
                node('q2_c2_ct2', 'Control 2', { weight: 12.5, score: 4.75 }),
                node('q2_c2_fin', 'Final', { weight: 50, score: 8, isFinal: true })
              ]
            },
            {
              id: 'q2_enia',
              name: 'ENIA',
              credits: 4.5,
              enrollments: 1,
              compensated: false,
              difficultyColor: null,
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q2_enia_p2', 'Parcial part 2', { weight: 20, score: 9.9, isFinal: true }),
                node('q2_enia_p1', 'Parcial part 1', { weight: 40, score: 9.7 }),
                node('q2_enia_tr', 'Treball mecanica vol', { weight: 30, score: 9 }),
                node('q2_enia_cl', 'Clase', { weight: 10, score: 10 })
              ]
            },
            {
              id: 'q2_expre',
              name: 'Expressio Grafica',
              credits: 7.5,
              enrollments: 1,
              compensated: false,
              difficultyColor: null,
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q2_ex_parc', 'Parcial', {
                  weight: 20,
                  calcMode: 'weighted',
                  children: [
                    node('q2_ex_p_lg', 'LG', {
                      weight: 25,
                      score: 9.5,
                      liftRule: { sourceNodeId: 'q2_ex_f_lg', triggerMin: 5, liftTo: 5 }
                    }),
                    node('q2_ex_p_pe', 'Perspectiva', {
                      weight: 25,
                      score: 0,
                      liftRule: { sourceNodeId: 'q2_ex_f_pe', triggerMin: 5, liftTo: 5 }
                    }),
                    node('q2_ex_p_no', 'Normalitzacio', {
                      weight: 50,
                      score: 4.7,
                      liftRule: { sourceNodeId: 'q2_ex_f_no', triggerMin: 5, liftTo: 5 }
                    })
                  ]
                }),
                node('q2_ex_pcad', 'Practiques CAD', { weight: 10, score: 8.8 }),
                node('q2_ex_proj', 'Projecte', { weight: 20, score: 9 }),
                node('q2_ex_ccad', 'Control CAD', { weight: 10, score: 8.4 }),
                node('q2_ex_fin', 'Final', {
                  weight: 40,
                  isFinal: true,
                  calcMode: 'weighted',
                  children: [
                    node('q2_ex_f_lg', 'LG', { weight: 25, score: 10 }),
                    node('q2_ex_f_pe', 'Perspectiva', { weight: 25, score: 1 }),
                    node('q2_ex_f_no', 'Normalitzacio', { weight: 50, score: 8.2 })
                  ]
                })
              ]
            },
            {
              id: 'q2_fisica2',
              name: 'Fisica II',
              credits: 6,
              enrollments: 1,
              compensated: false,
              difficultyColor: null,
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q2_f2_p1', 'Parcial 1', { weight: 32, score: 3.7 }),
                node('q2_f2_p2', 'Parcial 2', { weight: 43, score: 7.8, isFinal: true }),
                node('q2_f2_lab', 'Laboratori', {
                  weight: 15,
                  calcMode: 'weighted',
                  children: [
                    node('q2_f2_lab_pr', 'Practiques', {
                      weight: 70,
                      calcMode: 'average',
                      children: [
                        node('q2_f2_lp1', 'P1', { score: 9 }),
                        node('q2_f2_lp2', 'P2', { score: 9 }),
                        node('q2_f2_lp3', 'P3', { score: 9 }),
                        node('q2_f2_lp4', 'P4', { score: 10 }),
                        node('q2_f2_lp5', 'P5', { score: 7 })
                      ]
                    }),
                    node('q2_f2_lab_ct', 'Control', { weight: 30, score: 8.8 })
                  ]
                }),
                node('q2_f2_cont', 'Continua', {
                  weight: 10,
                  calcMode: 'weighted',
                  children: [
                    node('q2_f2_c1', 'Control 1', { weight: 50, score: 7.2 }),
                    node('q2_f2_c2', 'Control 2', { weight: 50, score: 6 })
                  ]
                })
              ]
            },
            {
              id: 'q2_quimica',
              name: 'Quimica',
              credits: 6,
              enrollments: 1,
              compensated: false,
              difficultyColor: null,
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q2_q_p1', 'Parcial 1', { weight: 30, score: 7 }),
                node('q2_q_p2', 'Parcial 2', { weight: 50, score: 3.58, isFinal: true }),
                node('q2_q_lab', 'Laboratori', {
                  weight: 10,
                  calcMode: 'average',
                  children: [
                    node('q2_q_lp1', 'P1', { score: 9 }),
                    node('q2_q_lp2', 'P2', { score: 8.9 }),
                    node('q2_q_lp3', 'P3', { score: 9.6 }),
                    node('q2_q_lp4', 'P4', { score: 8.6 }),
                    node('q2_q_lp5', 'P5', { score: 8 })
                  ]
                }),
                node('q2_q_quest', 'Questionaris', {
                  weight: 10,
                  calcMode: 'average',
                  children: [
                    node('q2_q_q0', 'Q0', { score: 9.34 }),
                    node('q2_q_q1', 'Q1', { score: 10 }),
                    node('q2_q_q2', 'Q2', { score: 7.85 }),
                    node('q2_q_q3', 'Q3', { score: 9.86 }),
                    node('q2_q_q4', 'Q4', { score: 10 }),
                    node('q2_q_q5', 'Q5', { score: 8.92 }),
                    node('q2_q_q6', 'Q6', { score: 10 }),
                    node('q2_q_q7', 'Q7', { score: 8.99 })
                  ]
                })
              ]
            }
          ]
        },
        {
          id: 'q3',
          name: 'Q3',
          phase: 2,
          subjects: [
            {
              id: 'q3_ampliacio',
              name: 'Ampliació',
              credits: 6,
              enrollments: 1,
              compensated: false,
              difficultyColor: '#ef4444', // Migrado de Excel Q3!A1 (#EA9999)
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q3_amp_c1', 'Control 1', { weight: 10, score: 6.67 }),
                node('q3_amp_parc', 'Parcial', {
                  weight: 30,
                  score: 6.10,
                  liftRule: { sourceNodeId: 'q3_amp_fin', triggerMin: 5, liftTo: 5 }
                }),
                node('q3_amp_c2', 'Control 2', { weight: 10, score: 9.70 }),
                node('q3_amp_fin', 'Final', { weight: 50, score: null, isFinal: true })
              ]
            },
            {
              id: 'q3_estadistica',
              name: 'Estadística',
              credits: 6,
              enrollments: 1,
              compensated: false,
              difficultyColor: '#ef4444', // Migrado de Excel Q3!A5 (#EA9999)
              finalsRoundingMode: 'ceil_int', // Migrado de Excel Q3!B26 ROUNDUP(..., 0)
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q3_est_prac', 'Practica', { weight: 10, score: 9 }),
                node('q3_est_quest', 'Questionaris', {
                  weight: 10,
                  calcMode: 'average',
                  children: [
                    node('q3_est_q1', 'Q1', { score: 10 }),
                    node('q3_est_q2', 'Q2', { score: 10 }),
                    node('q3_est_q3', 'Q3', { score: 10 }),
                    node('q3_est_q4', 'Q4', { score: 5 }),
                    node('q3_est_q5', 'Q5', { score: 5 }),
                    node('q3_est_q6', 'Q6', { score: 5 }),
                    node('q3_est_q7', 'Q7', { score: 5 }),
                    node('q3_est_q8', 'Q8', { score: 0 }),
                    node('q3_est_q9', 'Q9', { score: 10 })
                  ]
                }),
                node('q3_est_p1', 'Parcial 1', {
                  weight: 40,
                  score: 4.0,
                  hasRecovery: true,
                  recoveryScore: null
                }),
                node('q3_est_p2', 'Parcial 2', { weight: 40, score: null, isFinal: true })
              ]
            },
            {
              id: 'q3_fisica3',
              name: 'Fisica III',
              credits: 6,
              enrollments: 1,
              compensated: false,
              difficultyColor: '#10b981', // Migrado de Excel Q3!A10 (#B7E1CD)
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q3_f3_p1', 'Parcial 1', { weight: 40, score: 8.19 }),
                node('q3_f3_lab', 'Laboratori', {
                  weight: 10,
                  calcMode: 'weighted',
                  children: [
                    node('q3_f3_l_inf', 'Informes', { weight: 40, score: 10 }),
                    node('q3_f3_l_ex', 'Examen', { weight: 60, score: 10 })
                  ]
                }),
                node('q3_f3_p2', 'Parcial 2', { weight: 40, score: null, isFinal: true }),
                node('q3_f3_cont', 'Continua', {
                  weight: 10,
                  calcMode: 'average',
                  averageEmptyAsZero: false,
                  children: [
                    node('q3_f3_e1', 'E1', { score: 10 }),
                    node('q3_f3_e2', 'E2', { score: 10 }),
                    node('q3_f3_e3', 'E3', { score: 10 }),
                    node('q3_f3_e4', 'E4', { score: null }),
                    node('q3_f3_e5', 'E5', { score: null })
                  ]
                })
              ]
            },
            {
              id: 'q3_termo',
              name: 'Termo',
              credits: 6,
              enrollments: 1,
              compensated: false,
              difficultyColor: '#84cc16', // Migrado de Excel Q3!A15 (#D9EAD3)
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q3_ter_p1', 'Parcial 1', { weight: 30, score: 9.10 }),
                node('q3_ter_p2', 'Parcial 2', { weight: 40, score: null, isFinal: true }),
                node('q3_ter_lab', 'Laboratori', { weight: 15, score: 9.0 }),
                node('q3_ter_cont', 'Continua', {
                  weight: 15,
                  calcMode: 'weighted',
                  children: [
                    node('q3_ter_c1', 'Control 1', { weight: 50, score: 5 }),
                    node('q3_ter_c2', 'Control 2', { weight: 50, score: 5 })
                  ]
                })
              ]
            },
            {
              id: 'q3_vehicles',
              name: 'Vehicles',
              credits: 6,
              enrollments: 1,
              compensated: false,
              difficultyColor: '#10b981', // Migrado de Excel Q3!A19 (#B7E1CD)
              bonusPoints: 0,
              bonusActive: false,
              bonusLabel: '',
              calcMode: 'weighted',
              items: [
                node('q3_veh_p1', 'Parcial 1', { weight: 35, score: 8.30 }),
                node('q3_veh_p2', 'Parcial 2', { weight: 40, score: null, isFinal: true }),
                node('q3_veh_ct', 'Control', { weight: 10, score: 8.0 }),
                node('q3_veh_inf', 'Informe', { weight: 15, score: null }),
                node('q3_veh_pac', 'PAC (Extra +10%)', {
                  weight: 10,
                  isBonus: true,
                  calcMode: 'weighted',
                  children: [
                    node('q3_veh_p_est', 'Proba Estructural', { weight: 50, score: 10 }),
                    node('q3_veh_p_pos', 'Posició', { weight: 50, score: 10 })
                  ]
                })
              ]
            }
          ]
        }
      ]
    };
  }

  function getBlankUserData() {
    return {
      version: 3,
      settings: {
        degreeName: 'Mi Grado Universitario',
        totalCredits: 240,
        passGrade: 5.0,
        compMinGrade: 4.0,
        includeLastQuarterInGPA: false,
        phase1MaxComp: 2,
        phase2MaxCompLow: 2,
        phase2MaxCompHigh: 3,
        phase2HighThreshold: 5.5,
        finalsColors: getDefaultFinalsColors()
      },
      extraCredits: [],
      quarters: [
        {
          id: 'q1',
          name: 'Q1',
          phase: 1,
          subjects: []
        }
      ]
    };
  }

  global.UniDefaultData = {
    getDefaultData: getDefaultData,
    getBlankUserData: getBlankUserData,
    getDefaultFinalsColors: getDefaultFinalsColors,
    SUBJECT_COLOR_PRESETS: SUBJECT_COLOR_PRESETS,
    FINALS_COLOR_PRESETS: FINALS_COLOR_PRESETS,
    SUBJECT_CATEGORIES: SUBJECT_CATEGORIES,
    createNode: node
  };
})(window);
