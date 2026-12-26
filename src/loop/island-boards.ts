import type { LoopBoardDef } from './types';

export const LOOP_ISLAND_BOARDS: readonly LoopBoardDef[] = [
  {
    "id": "loop-97",
    "title": "The little hauler",
    "loopCapacity": 22,
    "truckCapacity": 24,
    "lanes": [
      [
        {"capacity": 12, "segments": [{"color": "blue", "count": 2}, {"color": "red", "count": 6}]},
        {
          "segments": [{"color": "red", "count": 14}, {"color": "green", "count": 8}, {"color": "red", "count": 2}]
        }
      ],
      [
        {"segments": [{"color": "green", "count": 6}, {"color": "blue", "count": 18}]},
        {"segments": [{"color": "red", "count": 16}, {"color": "green", "count": 6}]}
      ],
      [
        {
          "segments": [{"color": "blue", "count": 4}, {"color": "green", "count": 4}, {"color": "red", "count": 4}]
        }
      ]
    ],
    "loop": [{"color": "red", "count": 18}]
  },
  {
    "id": "loop-98",
    "title": "The crossing",
    "loopCapacity": 20,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "red", "count": 2}, {"color": "yellow", "count": 2}, {"color": "green", "count": 14}]
        },
        {"segments": [{"color": "red", "count": 16}, {"color": "yellow", "count": 8}]}
      ],
      [
        {
          "segments": [{"color": "yellow", "count": 2}, {"color": "red", "count": 4}, {"color": "blue", "count": 6}]
        },
        {"segments": [{"color": "yellow", "count": 4}, {"color": "red", "count": 20}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 4}, {"color": "yellow", "count": 2}, {"color": "red", "count": 18}]
        },
        {
          "segments": [{"color": "green", "count": 10}, {"color": "yellow", "count": 6}, {"color": "red", "count": 8}]
        }
      ]
    ],
    "loop": [{"color": "blue", "count": 18}],
    "trackShape": "eight"
  },
  {
    "id": "loop-99",
    "title": "Freight lane",
    "loopCapacity": 34,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "yellow", "count": 12}, {"color": "green", "count": 2}, {"color": "red", "count": 4}]
        },
        {"segments": [{"color": "blue", "count": 14}]}
      ],
      [
        {
          "segments": [{"color": "green", "count": 10}, {"color": "blue", "count": 10}, {"color": "green", "count": 4}]
        },
        {"segments": [{"color": "blue", "count": 12}, {"color": "yellow", "count": 12}]}
      ],
      [
        {
          "segments": [{"color": "blue", "count": 10}, {"color": "green", "count": 8}, {"color": "red", "count": 6}]
        },
        {"segments": [{"color": "red", "count": 20}, {"color": "blue", "count": 2}]}
      ]
    ],
    "loop": [{"color": "red", "count": 18}]
  },
  {
    "id": "loop-100",
    "title": "Dockside shuffle",
    "loopCapacity": 28,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "black", "count": 22}, {"color": "blue", "count": 2}]},
        {"segments": [{"color": "green", "count": 2}, {"color": "red", "count": 22}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 6}, {"color": "blue", "count": 16}, {"color": "black", "count": 2}]
        },
        {
          "segments": [{"color": "green", "count": 2}, {"color": "red", "count": 16}, {"color": "black", "count": 2}]
        }
      ],
      [
        {
          "segments": [{"color": "green", "count": 2}, {"color": "red", "count": 2}, {"color": "green", "count": 18}]
        },
        {"segments": [{"color": "black", "count": 22}, {"color": "red", "count": 2}]}
      ]
    ],
    "loop": [{"color": "blue", "count": 6}],
    "trackShape": "kidney"
  },
  {
    "id": "loop-101",
    "title": "Port of call",
    "loopCapacity": 24,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "red", "count": 2}, {"color": "blue", "count": 8}, {"color": "red", "count": 12}]
        },
        {
          "segments": [{"color": "red", "count": 8}, {"color": "green", "count": 8}, {"color": "blue", "count": 8}]
        }
      ],
      [
        {
          "segments": [{"color": "red", "count": 2}, {"color": "blue", "count": 4}, {"color": "red", "count": 18}]
        },
        {"segments": [{"color": "green", "count": 8}, {"color": "red", "count": 16}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 2}, {"color": "blue", "count": 4}, {"color": "green", "count": 8}],
          "pourAfter": "1:0"
        }
      ]
    ],
    "loop": [{"color": "red", "count": 12}]
  },
  {
    "id": "loop-102",
    "title": "Quay to quay",
    "loopCapacity": 26,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "blue", "count": 2}, {"color": "orange", "count": 12}]},
        {"segments": [{"color": "orange", "count": 22}, {"color": "green", "count": 2}]},
        {"segments": [{"color": "yellow", "count": 22}]}
      ],
      [
        {"segments": [{"color": "green", "count": 2}, {"color": "orange", "count": 22}]},
        {"segments": [{"color": "orange", "count": 2}, {"color": "red", "count": 22}]},
        {"segments": [{"color": "red", "count": 4}, {"color": "blue", "count": 20}]}
      ],
      [
        {
          "segments": [{"color": "yellow", "count": 2}, {"color": "green", "count": 20}, {"color": "orange", "count": 2}]
        },
        {
          "segments": [{"color": "red", "count": 2}, {"color": "blue", "count": 2}, {"color": "red", "count": 20}]
        }
      ]
    ],
    "loop": [{"color": "orange", "count": 12}],
    "trackShape": "delta"
  },
  {
    "id": "loop-103",
    "title": "Ferry break",
    "loopCapacity": 30,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "red", "count": 16}, {"color": "yellow", "count": 6}, {"color": "red", "count": 2}]
        },
        {"segments": [{"color": "yellow", "count": 2}, {"color": "green", "count": 22}]}
      ],
      [
        {
          "segments": [{"color": "orange", "count": 2}, {"color": "red", "count": 14}, {"color": "yellow", "count": 4}]
        },
        {"segments": [{"color": "blue", "count": 14}, {"color": "orange", "count": 10}]}
      ],
      [
        {
          "segments": [{"color": "green", "count": 2}, {"color": "orange", "count": 2}, {"color": "red", "count": 16}]
        },
        {
          "segments": [{"color": "yellow", "count": 2}, {"color": "orange", "count": 10}, {"color": "blue", "count": 10}]
        }
      ]
    ],
    "loop": [{"color": "yellow", "count": 10}]
  },
  {
    "id": "loop-104",
    "title": "Island express",
    "loopCapacity": 24,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "red", "count": 18}, {"color": "green", "count": 6}]},
        {"segments": [{"color": "red", "count": 2}, {"color": "blue", "count": 22}]},
        {"segments": [{"color": "green", "count": 8}, {"color": "orange", "count": 16}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 2}, {"color": "blue", "count": 2}, {"color": "yellow", "count": 20}]
        },
        {
          "segments": [{"color": "red", "count": 2}, {"color": "orange", "count": 4}, {"color": "green", "count": 16}]
        }
      ],
      [
        {
          "segments": [{"color": "orange", "count": 4}, {"color": "green", "count": 16}, {"color": "red", "count": 4}]
        },
        {"segments": [{"color": "yellow", "count": 4}, {"color": "red", "count": 20}]}
      ]
    ],
    "loop": [{"color": "green", "count": 2}]
  },
  {
    "id": "loop-105",
    "title": "The harbour bridge",
    "loopCapacity": 24,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "red", "count": 6}, {"color": "yellow", "count": 4}, {"color": "orange", "count": 10}]
        },
        {"segments": [{"color": "red", "count": 20}]},
        {
          "segments": [{"color": "green", "count": 2}, {"color": "red", "count": 2}, {"color": "blue", "count": 20}]
        }
      ],
      [
        {
          "segments": [{"color": "yellow", "count": 2}, {"color": "green", "count": 2}, {"color": "red", "count": 18}]
        },
        {
          "segments": [{"color": "blue", "count": 4}, {"color": "red", "count": 4}, {"color": "yellow", "count": 16}]
        }
      ],
      [
        {
          "segments": [{"color": "green", "count": 14}, {"color": "orange", "count": 2}, {"color": "green", "count": 6}]
        },
        {
          "segments": [{"color": "red", "count": 6}, {"color": "yellow", "count": 2}, {"color": "red", "count": 16}]
        }
      ]
    ],
    "loop": [{"color": "orange", "count": 12}],
    "trackShape": "eight"
  },
  {
    "id": "loop-106",
    "title": "The long haul",
    "loopCapacity": 24,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "green", "count": 4}, {"color": "red", "count": 2}, {"color": "green", "count": 18}],
          "pourAfter": "2:0"
        },
        {"segments": [{"color": "red", "count": 12}, {"color": "blue", "count": 12}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 4}, {"color": "green", "count": 2}, {"color": "red", "count": 18}]
        },
        {"segments": [{"color": "blue", "count": 10}, {"color": "red", "count": 14}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 10}, {"color": "blue", "count": 2}, {"color": "red", "count": 12}]
        }
      ]
    ],
    "loop": []
  },
  {
    "id": "loop-107",
    "title": "Traffic island",
    "loopCapacity": 22,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "blue", "count": 4}, {"color": "red", "count": 6}, {"color": "yellow", "count": 14}]
        },
        {"segments": [{"color": "blue", "count": 16}, {"color": "red", "count": 8}]}
      ],
      [
        {"segments": [{"color": "red", "count": 6}, {"color": "blue", "count": 14}]},
        {"segments": [{"color": "red", "count": 14}, {"color": "green", "count": 10}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 4}, {"color": "blue", "count": 6}, {"color": "red", "count": 4}]
        },
        {
          "segments": [{"color": "yellow", "count": 10}, {"color": "red", "count": 6}, {"color": "blue", "count": 8}]
        }
      ]
    ],
    "loop": [{"color": "green", "count": 14}]
  },
  {
    "id": "loop-108",
    "title": "A short bed at the quay",
    "loopCapacity": 20,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "red", "count": 2}, {"color": "green", "count": 2}, {"color": "red", "count": 8}],
          "capacity": 12
        },
        {"segments": [{"color": "blue", "count": 2}, {"color": "red", "count": 6}]}
      ],
      [{"segments": [{"color": "red", "count": 4}, {"color": "blue", "count": 20}]}],
      [
        {
          "segments": [{"color": "green", "count": 2}, {"color": "blue", "count": 2}, {"color": "green", "count": 20}]
        }
      ]
    ],
    "loop": [{"color": "red", "count": 16}]
  },
  {
    "id": "loop-109",
    "title": "The coast road",
    "loopCapacity": 24,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "green", "count": 4}, {"color": "orange", "count": 8}, {"color": "green", "count": 12}]
        },
        {"segments": [{"color": "red", "count": 22}]},
        {"segments": [{"color": "yellow", "count": 4}, {"color": "red", "count": 20}]}
      ],
      [
        {
          "segments": [{"color": "orange", "count": 4}, {"color": "green", "count": 8}, {"color": "blue", "count": 12}]
        },
        {"segments": [{"color": "blue", "count": 6}, {"color": "orange", "count": 12}]},
        {
          "segments": [{"color": "red", "count": 6}, {"color": "yellow", "count": 10}, {"color": "blue", "count": 8}]
        }
      ],
      [
        {
          "segments": [{"color": "yellow", "count": 2}, {"color": "blue", "count": 10}, {"color": "yellow", "count": 8}]
        }
      ]
    ],
    "loop": [{"color": "blue", "count": 12}],
    "trackShape": "kidney"
  },
  {
    "id": "loop-110",
    "title": "Harbour traffic",
    "loopCapacity": 32,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "blue", "count": 2}, {"color": "red", "count": 22}]},
        {
          "segments": [{"color": "red", "count": 2}, {"color": "blue", "count": 2}, {"color": "orange", "count": 20}]
        },
        {
          "segments": [{"color": "green", "count": 6}, {"color": "blue", "count": 4}, {"color": "green", "count": 14}]
        }
      ],
      [
        {"segments": [{"color": "yellow", "count": 2}, {"color": "red", "count": 22}]},
        {
          "segments": [{"color": "blue", "count": 2}, {"color": "green", "count": 4}, {"color": "blue", "count": 14}]
        }
      ],
      [
        {"segments": [{"color": "orange", "count": 4}, {"color": "red", "count": 18}]},
        {"segments": [{"color": "red", "count": 2}, {"color": "yellow", "count": 22}]}
      ]
    ],
    "loop": [{"color": "red", "count": 6}]
  },
  {
    "id": "loop-111",
    "title": "Linked tailboards",
    "loopCapacity": 24,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "red", "count": 4}, {"color": "blue", "count": 2}, {"color": "red", "count": 18}]
        },
        {"segments": [{"color": "blue", "count": 8}, {"color": "red", "count": 16}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 10}, {"color": "green", "count": 6}, {"color": "blue", "count": 8}]
        }
      ],
      [
        {
          "segments": [{"color": "red", "count": 10}, {"color": "blue", "count": 2}, {"color": "green", "count": 8}]
        }
      ],
      [
        {
          "segments": [{"color": "red", "count": 4}, {"color": "blue", "count": 4}, {"color": "red", "count": 10}]
        }
      ]
    ],
    "loop": [{"color": "green", "count": 10}],
    "couplings": [["0:0", "1:0"]]
  },
  {
    "id": "loop-112",
    "title": "Rush for the ferry",
    "loopCapacity": 22,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "red", "count": 12}, {"color": "orange", "count": 4}, {"color": "blue", "count": 8}]
        },
        {"segments": [{"color": "green", "count": 4}, {"color": "orange", "count": 20}]},
        {"segments": [{"color": "red", "count": 6}, {"color": "green", "count": 18}]},
        {
          "segments": [{"color": "orange", "count": 10}, {"color": "red", "count": 8}, {"color": "yellow", "count": 6}]
        }
      ],
      [
        {
          "segments": [{"color": "red", "count": 4}, {"color": "green", "count": 6}, {"color": "red", "count": 10}]
        },
        {"segments": [{"color": "green", "count": 20}]},
        {"segments": [{"color": "blue", "count": 16}, {"color": "red", "count": 6}]}
      ],
      [
        {"segments": [{"color": "red", "count": 20}, {"color": "orange", "count": 4}]},
        {"segments": [{"color": "yellow", "count": 18}, {"color": "red", "count": 6}]}
      ]
    ],
    "loop": [{"color": "orange", "count": 10}]
  },
  {
    "id": "loop-113",
    "title": "The tandem run",
    "loopCapacity": 32,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "green", "count": 2}, {"color": "red", "count": 22}]},
        {
          "segments": [{"color": "green", "count": 2}, {"color": "red", "count": 2}, {"color": "blue", "count": 20}]
        },
        {"segments": [{"color": "red", "count": 22}]},
        {"segments": [{"color": "green", "count": 16}, {"color": "red", "count": 8}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 4}, {"color": "green", "count": 14}, {"color": "blue", "count": 4}]
        },
        {"segments": [{"color": "red", "count": 2}, {"color": "green", "count": 22}]},
        {"segments": [{"color": "green", "count": 12}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 2}, {"color": "green", "count": 2}, {"color": "red", "count": 20}]
        },
        {
          "segments": [{"color": "blue", "count": 4}, {"color": "red", "count": 14}, {"color": "green", "count": 2}]
        }
      ]
    ],
    "loop": [{"color": "blue", "count": 20}],
    "couplings": [["0:0", "1:0"]]
  },
  {
    "id": "loop-114",
    "title": "The return trip",
    "loopCapacity": 30,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "red", "count": 6}, {"color": "blue", "count": 18}]},
        {"segments": [{"color": "red", "count": 14}, {"color": "yellow", "count": 10}]}
      ],
      [
        {"segments": [{"color": "yellow", "count": 16}, {"color": "green", "count": 8}]},
        {"segments": [{"color": "yellow", "count": 4}, {"color": "red", "count": 20}]}
      ],
      [
        {
          "segments": [{"color": "yellow", "count": 14}, {"color": "green", "count": 2}, {"color": "yellow", "count": 4}]
        },
        {
          "segments": [{"color": "red", "count": 4}, {"color": "blue", "count": 6}, {"color": "red", "count": 4}]
        }
      ]
    ],
    "loop": [{"color": "green", "count": 14}]
  },
  {
    "id": "loop-115",
    "title": "The inlet shuttle",
    "loopCapacity": 24,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "capacity": 12,
          "segments": [{"color": "red", "count": 2}, {"color": "green", "count": 4}, {"color": "red", "count": 6}]
        },
        {"segments": [{"color": "red", "count": 10}]}
      ],
      [
        {
          "segments": [{"color": "green", "count": 4}, {"color": "red", "count": 14}, {"color": "blue", "count": 6}]
        },
        {"segments": [{"color": "red", "count": 14}, {"color": "green", "count": 6}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 8}, {"color": "green", "count": 10}, {"color": "red", "count": 6}]
        }
      ]
    ],
    "loop": [{"color": "blue", "count": 18}],
    "trackShape": "delta"
  },
  {
    "id": "loop-116",
    "title": "Convoy home",
    "loopCapacity": 20,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "green", "count": 2}, {"color": "red", "count": 2}, {"color": "green", "count": 20}]
        },
        {"segments": [{"color": "red", "count": 20}, {"color": "blue", "count": 4}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 2}, {"color": "blue", "count": 2}, {"color": "red", "count": 20}]
        },
        {
          "segments": [{"color": "green", "count": 12}, {"color": "blue", "count": 8}, {"color": "red", "count": 4}]
        }
      ],
      [
        {"segments": [{"color": "green", "count": 22}]},
        {
          "segments": [{"color": "green", "count": 4}, {"color": "blue", "count": 6}, {"color": "red", "count": 14}]
        }
      ],
      [
        {
          "segments": [{"color": "red", "count": 10}, {"color": "blue", "count": 2}, {"color": "green", "count": 12}]
        }
      ]
    ],
    "loop": [{"color": "blue", "count": 2}],
    "couplings": [["0:0", "1:0"]]
  },
  // Windward Ridge and Starwatch Terrace.
  {
    "id": "loop-117",
    "title": "The short sledge",
    "loopCapacity": 24,
    "truckCapacity": 24,
    "lanes": [
      [
        {"capacity": 12, "segments": [{"color": "green", "count": 6}, {"color": "red", "count": 6}]},
        {
          "segments": [{"color": "red", "count": 6}, {"color": "blue", "count": 6}, {"color": "orange", "count": 12}]
        }
      ],
      [
        {
          "segments": [{"color": "green", "count": 14}, {"color": "orange", "count": 6}, {"color": "green", "count": 4}]
        }
      ],
      [{"segments": [{"color": "orange", "count": 6}, {"color": "red", "count": 6}]}],
      [{"segments": [{"color": "blue", "count": 18}]}]
    ],
    "loop": [{"color": "red", "count": 18}]
  },
  {
    "id": "loop-118",
    "title": "Room in the drift",
    "loopCapacity": 20,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "red", "count": 6}, {"color": "black", "count": 14}]},
        {"segments": [{"color": "black", "count": 4}, {"color": "red", "count": 18}]}
      ],
      [{"segments": [{"color": "orange", "count": 4}, {"color": "black", "count": 18}]}],
      [
        {"segments": [{"color": "orange", "count": 8}, {"color": "blue", "count": 14}]},
        {"segments": [{"color": "black", "count": 10}, {"color": "orange", "count": 12}]}
      ]
    ],
    "loop": [{"color": "blue", "count": 10}, {"color": "black", "count": 2}],
    "trackShape": "delta"
  },
  {
    "id": "loop-119",
    "title": "Snowbound",
    "loopCapacity": 32,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "blue", "count": 4}, {"color": "green", "count": 10}, {"color": "orange", "count": 8}],
          "pourAfter": "2:0"
        },
        {"segments": [{"color": "orange", "count": 20}]}
      ],
      [{"segments": [{"color": "blue", "count": 14}, {"color": "green", "count": 6}]}],
      [
        {
          "segments": [{"color": "green", "count": 8}, {"color": "blue", "count": 4}, {"color": "green", "count": 4}]
        }
      ],
      [
        {
          "segments": [{"color": "orange", "count": 2}, {"color": "green", "count": 20}, {"color": "blue", "count": 2}]
        }
      ]
    ],
    "loop": [{"color": "orange", "count": 18}],
    "trackShape": "eight"
  },
  {
    "id": "loop-120",
    "title": "The long descent",
    "loopCapacity": 22,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "red", "count": 18}, {"color": "yellow", "count": 2}, {"color": "red", "count": 4}]
        }
      ],
      [
        {"segments": [{"color": "green", "count": 4}, {"color": "yellow", "count": 20}]},
        {"segments": [{"color": "yellow", "count": 14}, {"color": "red", "count": 8}]},
        {"segments": [{"color": "black", "count": 8}, {"color": "green", "count": 16}]}
      ],
      [
        {"segments": [{"color": "red", "count": 22}]},
        {"segments": [{"color": "red", "count": 20}, {"color": "yellow", "count": 4}]}
      ],
      [
        {"segments": [{"color": "green", "count": 4}, {"color": "yellow", "count": 20}]},
        {"segments": [{"color": "yellow", "count": 2}, {"color": "black", "count": 16}]}
      ]
    ],
    "loop": [{"color": "yellow", "count": 10}]
  },
  {
    "id": "loop-121",
    "title": "Tied on the ice",
    "loopCapacity": 22,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "segments": [{"color": "blue", "count": 10}, {"color": "red", "count": 2}, {"color": "blue", "count": 12}]
        },
        {"segments": [{"color": "blue", "count": 4}, {"color": "green", "count": 14}]}
      ],
      [
        {"segments": [{"color": "blue", "count": 4}, {"color": "yellow", "count": 18}]},
        {"segments": [{"color": "green", "count": 10}, {"color": "blue", "count": 12}]}
      ],
      [
        {"segments": [{"color": "blue", "count": 4}, {"color": "red", "count": 20}]},
        {"segments": [{"color": "yellow", "count": 6}, {"color": "blue", "count": 16}]}
      ],
      [{"segments": [{"color": "blue", "count": 10}, {"color": "red", "count": 14}]}]
    ],
    "loop": [{"color": "red", "count": 12}],
    "couplings": [["0:0", "1:0"]]
  },
  {
    "id": "loop-122",
    "title": "Clear the small bed",
    "loopCapacity": 24,
    "truckCapacity": 24,
    "lanes": [
      [
        {"capacity": 12, "segments": [{"color": "red", "count": 6}, {"color": "orange", "count": 6}]},
        {
          "segments": [{"color": "red", "count": 8}, {"color": "blue", "count": 8}, {"color": "black", "count": 8}]
        }
      ],
      [
        {"segments": [{"color": "red", "count": 4}, {"color": "orange", "count": 6}]},
        {
          "segments": [{"color": "red", "count": 6}, {"color": "black", "count": 14}, {"color": "red", "count": 2}]
        }
      ],
      [
        {
          "segments": [{"color": "blue", "count": 4}, {"color": "orange", "count": 6}, {"color": "blue", "count": 12}],
          "pourAfter": "0:0"
        },
        {"segments": [{"color": "black", "count": 2}, {"color": "red", "count": 22}]}
      ]
    ],
    "loop": [{"color": "orange", "count": 18}],
    "trackShape": "kidney"
  },
  {
    "id": "loop-123",
    "title": "The halfway hut",
    "loopCapacity": 20,
    "truckCapacity": 24,
    "lanes": [
      [{"segments": [{"color": "blue", "count": 10}, {"color": "yellow", "count": 14}]}],
      [
        {
          "segments": [{"color": "black", "count": 4}, {"color": "green", "count": 4}, {"color": "black", "count": 16}]
        },
        {"segments": [{"color": "green", "count": 20}]},
        {"segments": [{"color": "yellow", "count": 10}, {"color": "red", "count": 14}]}
      ],
      [
        {"segments": [{"color": "blue", "count": 20}]},
        {
          "segments": [{"color": "blue", "count": 8}, {"color": "red", "count": 4}, {"color": "blue", "count": 10}]
        }
      ]
    ],
    "loop": [{"color": "red", "count": 6}, {"color": "black", "count": 4}]
  },
  {
    "id": "loop-124",
    "title": "Untie the little one",
    "loopCapacity": 22,
    "truckCapacity": 24,
    "lanes": [
      [
        {"capacity": 12, "segments": [{"color": "green", "count": 2}, {"color": "orange", "count": 10}]},
        {"segments": [{"color": "blue", "count": 2}, {"color": "orange", "count": 10}]}
      ],
      [
        {
          "segments": [{"color": "blue", "count": 4}, {"color": "green", "count": 16}, {"color": "blue", "count": 4}]
        }
      ],
      [
        {
          "segments": [{"color": "blue", "count": 14}, {"color": "orange", "count": 4}, {"color": "green", "count": 2}]
        }
      ],
      [
        {
          "segments": [{"color": "green", "count": 4}, {"color": "orange", "count": 12}, {"color": "blue", "count": 6}]
        }
      ]
    ],
    "loop": [{"color": "blue", "count": 18}],
    "couplings": [["0:0", "1:0"]]
  },
  {
    "id": "loop-125",
    "title": "Two gusts",
    "loopCapacity": 36,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "green", "count": 12}, {"color": "red", "count": 12}]},
        {
          "segments": [{"color": "green", "count": 8}, {"color": "blue", "count": 4}, {"color": "yellow", "count": 8}]
        }
      ],
      [{"segments": [{"color": "yellow", "count": 16}, {"color": "green", "count": 4}]}],
      [
        {
          "segments": [{"color": "red", "count": 4}, {"color": "green", "count": 8}, {"color": "red", "count": 12}]
        },
        {"segments": [{"color": "red", "count": 10}, {"color": "green", "count": 14}]}
      ],
      [{"segments": [{"color": "blue", "count": 20}]}]
    ],
    "loop": [{"color": "red", "count": 10}, {"color": "green", "count": 2}],
    "trackShape": "eight"
  },
  {
    "id": "loop-126",
    "title": "Through the white gate",
    "loopCapacity": 28,
    "truckCapacity": 24,
    "lanes": [
      [{"segments": [{"color": "blue", "count": 2}, {"color": "red", "count": 20}], "pourAfter": "1:1"}],
      [
        {"segments": [{"color": "yellow", "count": 10}, {"color": "green", "count": 8}]},
        {"segments": [{"color": "red", "count": 4}, {"color": "blue", "count": 20}]}
      ],
      [
        {"segments": [{"color": "blue", "count": 16}, {"color": "yellow", "count": 6}]},
        {
          "segments": [{"color": "yellow", "count": 4}, {"color": "green", "count": 16}, {"color": "blue", "count": 4}]
        }
      ],
      [{"segments": [{"color": "blue", "count": 6}, {"color": "yellow", "count": 12}]}]
    ],
    "loop": [{"color": "yellow", "count": 16}],
    "trackShape": "delta"
  },
  {
    "id": "loop-127",
    "title": "Waiting for the night",
    "loopCapacity": 28,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "red", "count": 2}, {"color": "yellow", "count": 22}]},
        {
          "capacity": 12,
          "segments": [{"color": "black", "count": 2}, {"color": "red", "count": 6}, {"color": "black", "count": 4}]
        }
      ],
      [
        {
          "segments": [{"color": "black", "count": 2}, {"color": "yellow", "count": 6}, {"color": "black", "count": 4}]
        },
        {"segments": [{"color": "yellow", "count": 2}, {"color": "black", "count": 22}]}
      ],
      [
        {"segments": [{"color": "black", "count": 4}, {"color": "yellow", "count": 18}]},
        {"segments": [{"color": "black", "count": 22}, {"color": "red", "count": 2}]}
      ]
    ],
    "loop": [{"color": "red", "count": 14}]
  },
  {
    "id": "loop-128",
    "title": "The dark side",
    "loopCapacity": 30,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "orange", "count": 4}, {"color": "green", "count": 16}]},
        {"segments": [{"color": "orange", "count": 22}]}
      ],
      [
        {
          "segments": [{"color": "orange", "count": 4}, {"color": "blue", "count": 6}, {"color": "green", "count": 10}]
        },
        {"segments": [{"color": "green", "count": 22}]}
      ],
      [
        {"segments": [{"color": "orange", "count": 4}, {"color": "blue", "count": 18}], "pourAfter": "1:0"},
        {"segments": [{"color": "green", "count": 8}, {"color": "orange", "count": 12}]}
      ]
    ],
    "loop": [{"color": "green", "count": 16}, {"color": "orange", "count": 2}],
    "trackShape": "kidney"
  },
  {
    "id": "loop-129",
    "title": "Third light",
    "loopCapacity": 32,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "green", "count": 10}, {"color": "blue", "count": 14}]},
        {
          "segments": [{"color": "green", "count": 8}, {"color": "orange", "count": 8}, {"color": "green", "count": 8}]
        }
      ],
      [{"segments": [{"color": "blue", "count": 6}, {"color": "orange", "count": 16}]}],
      [
        {
          "segments": [{"color": "green", "count": 6}, {"color": "blue", "count": 10}, {"color": "green", "count": 8}]
        },
        {"segments": [{"color": "green", "count": 6}, {"color": "blue", "count": 8}]}
      ]
    ],
    "loop": [{"color": "green", "count": 2}, {"color": "blue", "count": 10}],
    "couplings": [["0:0", "1:0"]],
    "trackShape": "delta"
  },
  {
    "id": "loop-130",
    "title": "Two small satellites",
    "loopCapacity": 30,
    "truckCapacity": 24,
    "lanes": [
      [
        {"capacity": 12, "segments": [{"color": "orange", "count": 4}, {"color": "blue", "count": 8}]},
        {"segments": [{"color": "blue", "count": 10}]}
      ],
      [
        {"capacity": 12, "segments": [{"color": "orange", "count": 4}, {"color": "blue", "count": 8}]},
        {"segments": [{"color": "orange", "count": 8}, {"color": "green", "count": 12}]}
      ],
      [
        {"segments": [{"color": "green", "count": 20}, {"color": "orange", "count": 4}]},
        {"segments": [{"color": "blue", "count": 8}, {"color": "green", "count": 16}]}
      ],
      [{"segments": [{"color": "blue", "count": 14}, {"color": "orange", "count": 10}]}]
    ],
    "loop": [{"color": "orange", "count": 18}]
  },
  {
    "id": "loop-131",
    "title": "Orbital rendezvous",
    "loopCapacity": 20,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "green", "count": 10}, {"color": "red", "count": 8}]},
        {"segments": [{"color": "blue", "count": 4}, {"color": "orange", "count": 20}]}
      ],
      [{"segments": [{"color": "red", "count": 2}, {"color": "blue", "count": 20}]}],
      [
        {
          "segments": [{"color": "orange", "count": 4}, {"color": "red", "count": 6}, {"color": "black", "count": 14}]
        },
        {"segments": [{"color": "green", "count": 22}]},
        {"segments": [{"color": "red", "count": 12}, {"color": "green", "count": 12}]}
      ],
      [{"segments": [{"color": "green", "count": 4}, {"color": "red", "count": 20}]}]
    ],
    "loop": [{"color": "black", "count": 10}],
    "couplings": [["0:1", "1:0"]],
    "trackShape": "eight"
  },
  {
    "id": "loop-132",
    "title": "The eclipse",
    "loopCapacity": 30,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "capacity": 12,
          "segments": [{"color": "red", "count": 2}, {"color": "blue", "count": 8}],
          "pourAfter": "2:0"
        },
        {"segments": [{"color": "yellow", "count": 8}, {"color": "blue", "count": 4}]}
      ],
      [{"segments": [{"color": "blue", "count": 10}, {"color": "yellow", "count": 14}]}],
      [
        {
          "segments": [{"color": "blue", "count": 4}, {"color": "red", "count": 4}, {"color": "yellow", "count": 16}]
        }
      ],
      [{"segments": [{"color": "blue", "count": 10}, {"color": "red", "count": 10}]}]
    ],
    "loop": [{"color": "red", "count": 8}, {"color": "yellow", "count": 10}]
  },
  {
    "id": "loop-133",
    "title": "A small spark",
    "loopCapacity": 20,
    "truckCapacity": 24,
    "lanes": [
      [
        {"capacity": 12, "segments": [{"color": "yellow", "count": 6}, {"color": "red", "count": 6}]},
        {"segments": [{"color": "yellow", "count": 6}, {"color": "red", "count": 6}]}
      ],
      [{"segments": [{"color": "green", "count": 6}, {"color": "blue", "count": 18}]}],
      [
        {"segments": [{"color": "red", "count": 18}, {"color": "yellow", "count": 6}]},
        {"segments": [{"color": "blue", "count": 6}, {"color": "green", "count": 18}]}
      ]
    ],
    "loop": [{"color": "yellow", "count": 6}, {"color": "red", "count": 6}],
    "trackShape": "eight"
  },
  {
    "id": "loop-134",
    "title": "The observatory gate",
    "loopCapacity": 32,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "blue", "count": 6}, {"color": "green", "count": 16}]},
        {"segments": [{"color": "blue", "count": 18}]}
      ],
      [
        {
          "segments": [{"color": "red", "count": 4}, {"color": "blue", "count": 4}, {"color": "green", "count": 12}]
        },
        {"segments": [{"color": "red", "count": 20}]}
      ],
      [{"segments": [{"color": "green", "count": 6}, {"color": "blue", "count": 16}], "pourAfter": "1:0"}],
      [{"segments": [{"color": "blue", "count": 4}, {"color": "green", "count": 20}]}]
    ],
    "loop": [{"color": "green", "count": 18}],
    "trackShape": "kidney"
  },
  {
    "id": "loop-135",
    "title": "Cast off the big one",
    "loopCapacity": 30,
    "truckCapacity": 24,
    "lanes": [
      [
        {
          "capacity": 12,
          "segments": [{"color": "green", "count": 2}, {"color": "yellow", "count": 2}, {"color": "orange", "count": 8}]
        }
      ],
      [
        {"segments": [{"color": "red", "count": 2}, {"color": "green", "count": 22}]},
        {"segments": [{"color": "yellow", "count": 6}, {"color": "red", "count": 16}]}
      ],
      [
        {"segments": [{"color": "orange", "count": 10}, {"color": "yellow", "count": 14}]},
        {"segments": [{"color": "red", "count": 6}, {"color": "orange", "count": 4}]}
      ],
      [
        {
          "segments": [{"color": "orange", "count": 14}, {"color": "yellow", "count": 2}, {"color": "blue", "count": 8}]
        }
      ]
    ],
    "loop": [{"color": "blue", "count": 16}],
    "couplings": [["0:0", "1:0"]]
  },
  {
    "id": "loop-136",
    "title": "Last orbit home",
    "loopCapacity": 34,
    "truckCapacity": 24,
    "lanes": [
      [
        {"segments": [{"color": "green", "count": 14}]},
        {
          "segments": [{"color": "green", "count": 10}, {"color": "yellow", "count": 6}, {"color": "green", "count": 8}]
        }
      ],
      [
        {
          "segments": [{"color": "blue", "count": 4}, {"color": "green", "count": 10}, {"color": "yellow", "count": 10}]
        },
        {"segments": [{"color": "blue", "count": 18}, {"color": "green", "count": 4}]}
      ],
      [
        {
          "segments": [{"color": "yellow", "count": 8}, {"color": "green", "count": 4}, {"color": "red", "count": 12}]
        }
      ],
      [{"segments": [{"color": "green", "count": 22}, {"color": "blue", "count": 2}]}]
    ],
    "loop": [{"color": "red", "count": 12}],
    "couplings": [["2:0", "3:0"]]
  }
];
