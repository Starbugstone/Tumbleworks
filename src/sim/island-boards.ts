import type { BoardDef } from './types';

export const FUNNEL_ISLAND_BOARDS: readonly BoardDef[] = [
  {
    "id": "board-94",
    "title": "A little more room",
    "beltCapacity": 16,
    "boxSize": 3,
    "supplies": [
      [{"color": "orange", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "blue", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "yellow", "count": 9}]
    ],
    "docks": [
      ["yellow", "red", "yellow", "orange", "red", "red", "red", "red"],
      ["green", "yellow", "red", "yellow", "red", "blue", "blue", "orange"],
      ["green", "yellow", "green", "blue", "red", "orange", "red", "yellow"]
    ],
    "trackShape": "delta"
  },
  {
    "id": "board-95",
    "title": "Crates in reserve",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "orange", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "red", "count": 6}, {"color": "blue", "count": 9}],
      [{"color": "yellow", "count": 9}, {"color": "yellow", "count": 9}]
    ],
    "docks": [
      ["green", "red", "yellow", "orange", "red", "yellow", "yellow", "red", "yellow", "green", "red", "red"],
      ["red", "yellow", "green", "red", "blue", "red", "orange", "yellow", "blue", "orange", "blue"]
    ]
  },
  {
    "id": "board-96",
    "title": "Short crates, crossed straps",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "red", "count": 9}, {"color": "yellow", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "yellow", "count": 9}, {"color": "green", "count": 6}]
    ],
    "docks": [
      ["green", "yellow", "red", "yellow", "yellow", "yellow", "blue"],
      ["red", "yellow", "yellow", "red", "yellow", "red", "blue"],
      ["yellow", "green", "blue", "yellow", "red", "red"]
    ],
    "predecessors": {"0": [], "1": [0, 3], "2": [1], "3": [], "4": [3], "5": [], "6": [5]}
  },
  {
    "id": "board-97",
    "title": "Across the belt",
    "beltCapacity": 26,
    "boxSize": 3,
    "supplies": [
      [{"color": "red", "count": 9}, {"color": "green", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "yellow", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "blue", "count": 9}, {"color": "orange", "count": 9}]
    ],
    "docks": [
      [
        "green",
        "blue",
        "yellow",
        "yellow",
        "red",
        "red",
        "blue",
        "red",
        "green",
        "red",
        "red",
        "yellow",
        "green",
        "blue"
      ],
      [
        "yellow",
        "red",
        "red",
        "red",
        "yellow",
        "orange",
        "red",
        "orange",
        "green",
        "green",
        "orange",
        "yellow",
        "green"
      ]
    ],
    "trackShape": "eight"
  },
  {
    "id": "board-98",
    "title": "Room for the next crate",
    "beltCapacity": 16,
    "boxSize": 3,
    "supplies": [
      [{"color": "orange", "count": 9}, {"color": "orange", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "green", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "blue", "count": 9}]
    ],
    "docks": [
      ["orange", "yellow", "red", "red", "blue", "blue", "red", "green"],
      ["red", "red", "orange", "red", "green", "orange", "red", "blue"],
      ["yellow", "orange", "orange", "orange", "green", "red", "yellow", "red"]
    ]
  },
  {
    "id": "board-99",
    "title": "Small loads first",
    "beltCapacity": 22,
    "boxSize": 3,
    "supplies": [
      [{"color": "yellow", "count": 9}, {"color": "orange", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "blue", "count": 9}, {"color": "yellow", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "blue", "count": 9}, {"color": "red", "count": 9}, {"color": "red", "count": 9}]
    ],
    "docks": [
      ["yellow", "green", "blue", "orange", "blue", "green", "red", "green", "yellow"],
      ["orange", "yellow", "blue", "yellow", "red", "yellow", "yellow", "red", "blue"],
      ["red", "yellow", "orange", "blue", "red", "yellow", "blue", "yellow", "red"]
    ],
    "trackShape": "kidney"
  },
  {
    "id": "board-100",
    "title": "Two queues to watch",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "green", "count": 9}, {"color": "orange", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "yellow", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "red", "count": 9}]
    ],
    "docks": [
      ["orange", "red", "blue", "red", "blue", "yellow", "blue", "green"],
      ["blue", "yellow", "green", "green", "orange", "orange", "blue", "red"],
      ["green", "yellow", "green", "blue", "red", "red", "green", "red"]
    ]
  },
  {
    "id": "board-101",
    "title": "Leave a crate for later",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "red", "count": 3}, {"color": "green", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "blue", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "yellow", "count": 6}, {"color": "yellow", "count": 9}]
    ],
    "docks": [
      ["green", "red", "green", "blue", "green", "blue"],
      ["yellow", "red", "yellow", "green", "blue", "green"],
      ["red", "yellow", "yellow", "yellow", "red", "green"]
    ]
  },
  {
    "id": "board-102",
    "title": "Past the bend",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "red", "count": 9}, {"color": "black", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "orange", "count": 9}, {"color": "green", "count": 9}, {"color": "black", "count": 9}],
      [{"color": "blue", "count": 9}, {"color": "blue", "count": 6}],
      [{"color": "black", "count": 3}, {"color": "orange", "count": 6}]
    ],
    "docks": [
      ["black", "black", "red", "blue", "black", "orange", "blue", "black", "blue"],
      ["blue", "green", "blue", "red", "green", "green", "red", "black", "orange"],
      ["black", "red", "orange", "orange", "red", "red", "orange", "black"]
    ]
  },
  {
    "id": "board-103",
    "title": "Keep a dock clear",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "red", "count": 9}, {"color": "green", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "red", "count": 9}],
      [{"color": "yellow", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "blue", "count": 9}, {"color": "orange", "count": 9}]
    ],
    "docks": [
      ["green", "yellow", "red", "blue", "green", "red", "green"],
      ["yellow", "red", "yellow", "red", "green", "orange", "green"],
      ["blue", "yellow", "red", "red", "red", "yellow", "blue"],
      ["red", "red", "orange", "orange", "green", "yellow"]
    ]
  },
  {
    "id": "board-104",
    "title": "A measured pour",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "red", "count": 9}, {"color": "blue", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "yellow", "count": 9}, {"color": "green", "count": 9}]
    ],
    "docks": [
      ["red", "red", "green", "green", "red", "red", "red"],
      ["blue", "red", "blue", "red", "red", "red", "blue"],
      ["green", "red", "yellow", "red", "yellow", "yellow", "red"]
    ],
    "pairs": [[0, 3]]
  },
  {
    "id": "board-105",
    "title": "Before the shutter",
    "beltCapacity": 15,
    "boxSize": 3,
    "supplies": [
      [
        {"color": "blue", "count": 9},
        {"color": "red", "count": 9},
        {"color": "blue", "count": 9},
        {"color": "orange", "count": 9}
      ],
      [{"color": "yellow", "count": 9}, {"color": "red", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "green", "count": 9}, {"color": "red", "count": 9}, {"color": "orange", "count": 9}]
    ],
    "docks": [
      ["red", "red", "red", "red", "red", "yellow", "orange", "blue", "orange", "red"],
      ["yellow", "green", "green", "green", "blue", "orange", "orange", "green", "red", "green"],
      ["blue", "blue", "red", "green", "blue", "orange", "yellow", "blue", "red", "orange"]
    ]
  },
  {
    "id": "board-106",
    "title": "Pick the opening",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "blue", "count": 9}, {"color": "blue", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "red", "count": 6}, {"color": "red", "count": 3}],
      [{"color": "green", "count": 9}, {"color": "green", "count": 9}]
    ],
    "docks": [
      ["yellow", "green", "red", "green", "blue", "green"],
      ["yellow", "blue", "yellow", "red", "green", "blue"],
      ["blue", "green", "green", "blue", "blue", "red"]
    ]
  },
  {
    "id": "board-107",
    "title": "The dock behind the shutter",
    "beltCapacity": 19,
    "boxSize": 3,
    "supplies": [
      [{"color": "green", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "red", "count": 6}, {"color": "blue", "count": 9}],
      [{"color": "orange", "count": 9}, {"color": "yellow", "count": 9}]
    ],
    "docks": [
      ["green", "blue", "orange", "orange", "blue", "yellow", "blue", "green", "yellow", "red", "red", "red"],
      ["yellow", "green", "blue", "blue", "blue", "red", "orange", "blue", "blue", "blue", "red"]
    ],
    "seals": [{"dock": 0, "after": {"dock": 1, "box": 0}}],
    "trackShape": "kidney"
  },
  {
    "id": "board-108",
    "title": "Room for a breather",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "black", "count": 9}, {"color": "red", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "black", "count": 9}, {"color": "yellow", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "green", "count": 9}]
    ],
    "docks": [
      ["yellow", "yellow", "red", "red", "black", "green", "black", "black"],
      ["green", "red", "green", "red", "black", "black", "green", "green"],
      ["yellow", "red", "green", "black", "green", "red", "green", "green"]
    ]
  },
  {
    "id": "board-109",
    "title": "One handle, one shutter",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "blue", "count": 9}],
      [{"color": "yellow", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "orange", "count": 9}, {"color": "red", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "green", "count": 9}, {"color": "red", "count": 9}]
    ],
    "docks": [
      ["orange", "red", "blue", "red", "blue", "yellow", "blue", "green"],
      ["blue", "yellow", "green", "green", "orange", "orange", "blue", "red"],
      ["green", "yellow", "green", "blue", "red", "red", "green", "red"]
    ],
    "seals": [{"dock": 0, "after": {"dock": 1, "box": 1}}],
    "pairs": [[2, 6]]
  },
  {
    "id": "board-110",
    "title": "Unlock the next dock",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "orange", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "blue", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "green", "count": 9}, {"color": "red", "count": 9}]
    ],
    "docks": [
      ["orange", "red", "blue", "red", "blue", "yellow", "blue", "green"],
      ["blue", "yellow", "green", "green", "orange", "orange", "blue", "red"],
      ["green", "yellow", "green", "blue", "red", "red", "green", "red"]
    ],
    "seals": [{"dock": 0, "after": {"dock": 1, "box": 0}}]
  },
  {
    "id": "board-111",
    "title": "The last tight lap",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "green", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "yellow", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "green", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "blue", "count": 9}]
    ],
    "docks": [
      ["green", "yellow", "blue", "red", "yellow", "green", "green", "yellow"],
      ["yellow", "red", "red", "red", "yellow", "yellow", "blue", "green"],
      ["red", "green", "yellow", "yellow", "yellow", "green", "blue", "red"]
    ]
  },
  {
    "id": "board-112",
    "title": "Back to the docks",
    "beltCapacity": 20,
    "boxSize": 3,
    "supplies": [
      [{"color": "yellow", "count": 9}, {"color": "blue", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "orange", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "blue", "count": 9}, {"color": "green", "count": 9}]
    ],
    "docks": [
      ["yellow", "yellow", "blue", "yellow", "orange", "green", "red", "blue", "blue"],
      ["red", "blue", "red", "red", "yellow", "red", "orange", "red", "blue"],
      ["blue", "green", "yellow", "red", "yellow", "green", "red", "red", "orange"]
    ],
    "trackShape": "delta"
  },
  // Windward Ridge and Starwatch Terrace.
  {
    "id": "board-113",
    "title": "Lee of the ridge",
    "beltCapacity": 19,
    "boxSize": 3,
    "supplies": [
      [{"color": "red", "count": 9}, {"color": "orange", "count": 6}, {"color": "orange", "count": 9}],
      [{"color": "black", "count": 9}, {"color": "blue", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "blue", "count": 9}]
    ],
    "docks": [
      ["black", "red", "orange", "blue", "red", "red", "blue", "red"],
      ["blue", "black", "orange", "blue", "red", "black", "red", "red"],
      ["orange", "blue", "orange", "orange", "red", "blue", "red"]
    ],
    "trackShape": "kidney"
  },
  {
    "id": "board-114",
    "title": "Fork in the snow",
    "beltCapacity": 16,
    "boxSize": 3,
    "supplies": [
      [{"color": "red", "count": 9}, {"color": "orange", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "orange", "count": 9}, {"color": "blue", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "orange", "count": 9}, {"color": "blue", "count": 9}]
    ],
    "docks": [
      ["red", "blue", "orange", "orange", "blue", "red", "orange", "red"],
      ["orange", "blue", "blue", "red", "orange", "orange", "yellow", "red"],
      ["yellow", "blue", "orange", "red", "orange", "orange", "yellow", "blue"]
    ],
    "predecessors": {"0": [], "1": [0, 6], "2": [1], "3": [], "4": [3, 6], "5": [4], "6": [], "7": [6]}
  },
  {
    "id": "board-115",
    "title": "Roped together",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "red", "count": 9}, {"color": "blue", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "orange", "count": 6}, {"color": "black", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "orange", "count": 6}, {"color": "blue", "count": 9}]
    ],
    "docks": [
      ["orange", "red", "red", "blue", "black", "red", "orange", "black", "blue", "orange", "blue"],
      ["red", "blue", "blue", "black", "blue", "blue", "red", "orange", "blue", "blue", "red"]
    ],
    "pallets": [[0, 1]]
  },
  {
    "id": "board-116",
    "title": "Under the cornice",
    "beltCapacity": 16,
    "boxSize": 3,
    "supplies": [
      [{"color": "orange", "count": 9}, {"color": "green", "count": 9}, {"color": "orange", "count": 9}],
      [{"color": "blue", "count": 9}, {"color": "yellow", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "orange", "count": 9}, {"color": "green", "count": 9}, {"color": "blue", "count": 9}]
    ],
    "docks": [
      ["yellow", "orange", "green", "yellow", "orange", "blue", "yellow", "green", "orange"],
      ["orange", "blue", "green", "green", "green", "orange", "yellow", "blue", "orange"],
      ["green", "blue", "orange", "yellow", "blue", "yellow", "blue", "orange", "orange"]
    ],
    "trackShape": "delta",
    "seals": [{"dock": 1, "after": {"dock": 0, "box": 1}}]
  },
  {
    "id": "board-117",
    "title": "Split drift",
    "beltCapacity": 22,
    "boxSize": 3,
    "supplies": [
      [{"color": "blue", "count": 9}, {"color": "black", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "yellow", "count": 9}, {"color": "red", "count": 9}, {"color": "black", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "black", "count": 9}, {"color": "red", "count": 9}]
    ],
    "docks": [
      ["green", "blue", "yellow", "black", "black", "blue", "red", "blue", "yellow"],
      ["black", "red", "red", "red", "black", "red", "yellow", "black", "red"],
      ["black", "red", "green", "black", "red", "red", "black", "green", "black"]
    ],
    "trackShape": "kidney",
    "pallets": [[0, 1]]
  },
  {
    "id": "board-118",
    "title": "A dusting of snow",
    "beltCapacity": 26,
    "boxSize": 3,
    "supplies": [
      [{"color": "red", "count": 9}, {"color": "black", "count": 9}, {"color": "black", "count": 9}],
      [{"color": "black", "count": 9}, {"color": "green", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "red", "count": 6}, {"color": "green", "count": 9}, {"color": "green", "count": 9}]
    ],
    "docks": [
      [
        "green",
        "red",
        "red",
        "green",
        "green",
        "yellow",
        "black",
        "red",
        "black",
        "black",
        "red",
        "red",
        "yellow"
      ],
      [
        "yellow",
        "black",
        "green",
        "black",
        "black",
        "green",
        "green",
        "black",
        "green",
        "black",
        "green",
        "black",
        "green"
      ]
    ],
    "trackShape": "eight"
  },
  {
    "id": "board-119",
    "title": "Snow bridge",
    "beltCapacity": 16,
    "boxSize": 3,
    "supplies": [
      [{"color": "yellow", "count": 9}, {"color": "blue", "count": 3}, {"color": "red", "count": 9}],
      [{"color": "yellow", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "yellow", "count": 6}, {"color": "red", "count": 9}],
      [{"color": "orange", "count": 9}, {"color": "blue", "count": 9}]
    ],
    "docks": [
      ["blue", "blue", "blue", "blue", "blue", "orange", "yellow", "red"],
      ["yellow", "orange", "red", "yellow", "blue", "red", "blue", "red"],
      ["yellow", "red", "yellow", "yellow", "orange", "red", "yellow", "yellow"]
    ],
    "pairs": [[1, 5]]
  },
  {
    "id": "board-120",
    "title": "Where the trails meet",
    "beltCapacity": 16,
    "boxSize": 3,
    "supplies": [
      [{"color": "green", "count": 6}, {"color": "blue", "count": 9}, {"color": "black", "count": 9}],
      [{"color": "orange", "count": 6}, {"color": "red", "count": 9}],
      [{"color": "blue", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "green", "count": 9}, {"color": "red", "count": 9}]
    ],
    "docks": [
      ["blue", "green", "black", "orange", "blue", "blue", "blue", "black", "green"],
      ["red", "red", "blue", "black", "red", "red", "green", "blue"],
      ["green", "blue", "orange", "red", "green", "red", "blue", "blue"]
    ],
    "trackShape": "delta",
    "predecessors": {"0": [], "1": [0, 3], "2": [1], "3": [], "4": [3], "5": [], "6": [5], "7": [], "8": [7]}
  },
  {
    "id": "board-121",
    "title": "Avalanche line",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "blue", "count": 3}, {"color": "green", "count": 6}, {"color": "blue", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "green", "count": 6}, {"color": "blue", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "yellow", "count": 9}, {"color": "red", "count": 6}]
    ],
    "docks": [
      ["blue", "green", "red", "blue", "yellow", "blue", "red", "blue", "blue", "red", "green"],
      ["red", "green", "yellow", "red", "red", "green", "yellow", "blue", "blue", "red", "red"]
    ],
    "pallets": [[0, 1]]
  },
  {
    "id": "board-122",
    "title": "Clear air on the summit",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "red", "count": 9}, {"color": "green", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "black", "count": 3}, {"color": "yellow", "count": 9}],
      [{"color": "orange", "count": 9}, {"color": "orange", "count": 9}]
    ],
    "docks": [
      ["black", "green", "red", "yellow", "green", "red", "red", "green"],
      ["green", "yellow", "green", "yellow", "orange", "orange", "orange"],
      ["orange", "orange", "red", "orange", "red", "red", "green"]
    ],
    "seals": [{"dock": 2, "after": {"dock": 0, "box": 0}}]
  },
  {
    "id": "board-123",
    "title": "First star out",
    "beltCapacity": 16,
    "boxSize": 3,
    "supplies": [
      [{"color": "green", "count": 6}, {"color": "green", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "orange", "count": 9}, {"color": "blue", "count": 9}, {"color": "green", "count": 3}],
      [{"color": "black", "count": 9}, {"color": "black", "count": 6}],
      [{"color": "black", "count": 9}]
    ],
    "docks": [
      ["yellow", "orange", "orange", "black", "yellow", "green", "green", "black"],
      ["blue", "black", "blue", "green", "orange", "black", "black", "green"],
      ["green", "black", "black", "blue", "green", "yellow", "black"]
    ],
    "trackShape": "delta"
  },
  {
    "id": "board-124",
    "title": "Open to the sky",
    "beltCapacity": 16,
    "boxSize": 3,
    "supplies": [
      [{"color": "orange", "count": 9}, {"color": "black", "count": 9}, {"color": "red", "count": 3}],
      [{"color": "orange", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "green", "count": 9}, {"color": "orange", "count": 9}],
      [{"color": "blue", "count": 9}]
    ],
    "docks": [
      ["green", "blue", "orange", "blue", "red", "green", "black", "orange"],
      ["orange", "orange", "green", "blue", "orange", "blue", "black"],
      ["black", "blue", "orange", "orange", "orange", "blue", "orange"]
    ],
    "pairs": [[0, 3]],
    "seals": [{"dock": 1, "after": {"dock": 0, "box": 0}}]
  },
  {
    "id": "board-125",
    "title": "The crescent side",
    "beltCapacity": 19,
    "boxSize": 3,
    "supplies": [
      [
        {"color": "blue", "count": 9},
        {"color": "green", "count": 9},
        {"color": "black", "count": 9},
        {"color": "blue", "count": 9}
      ],
      [{"color": "orange", "count": 9}, {"color": "yellow", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "black", "count": 9}, {"color": "yellow", "count": 9}]
    ],
    "docks": [
      ["yellow", "blue", "blue", "green", "blue", "yellow", "yellow", "orange", "yellow"],
      ["black", "yellow", "blue", "black", "black", "yellow", "green", "green", "black"],
      ["blue", "blue", "yellow", "yellow", "black", "orange", "orange", "black", "yellow"]
    ],
    "trackShape": "kidney",
    "predecessors": {"0": [], "1": [0, 7], "2": [1], "3": [2], "4": [], "5": [4], "6": [5], "7": [], "8": [7]}
  },
  {
    "id": "board-126",
    "title": "Past the full moon",
    "beltCapacity": 16,
    "boxSize": 3,
    "supplies": [
      [{"color": "green", "count": 9}, {"color": "red", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "black", "count": 9}, {"color": "blue", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "green", "count": 9}]
    ],
    "docks": [
      ["red", "green", "red", "green", "green", "blue", "red", "blue"],
      ["blue", "blue", "black", "blue", "red", "green", "red", "green"],
      ["green", "black", "black", "green", "blue", "red", "green", "green"]
    ],
    "pallets": [[0, 1]],
    "seals": [{"dock": 2, "after": {"dock": 1, "box": 0}}]
  },
  {
    "id": "board-127",
    "title": "Meridian crossing",
    "beltCapacity": 30,
    "boxSize": 3,
    "supplies": [
      [
        {"color": "red", "count": 9},
        {"color": "black", "count": 9},
        {"color": "green", "count": 9},
        {"color": "orange", "count": 9}
      ],
      [{"color": "red", "count": 9}, {"color": "black", "count": 9}, {"color": "orange", "count": 9}],
      [{"color": "red", "count": 9}, {"color": "blue", "count": 9}, {"color": "blue", "count": 9}]
    ],
    "docks": [
      [
        "red",
        "black",
        "black",
        "red",
        "orange",
        "blue",
        "blue",
        "green",
        "red",
        "orange",
        "orange",
        "black",
        "red",
        "black",
        "blue"
      ],
      [
        "red",
        "green",
        "black",
        "blue",
        "black",
        "orange",
        "red",
        "red",
        "orange",
        "blue",
        "orange",
        "blue",
        "red",
        "green",
        "red"
      ]
    ],
    "trackShape": "wide-eight"
  },
  {
    "id": "board-128",
    "title": "Shooting star",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "yellow", "count": 9}, {"color": "red", "count": 6}, {"color": "yellow", "count": 9}],
      [{"color": "black", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "black", "count": 9}, {"color": "green", "count": 9}]
    ],
    "docks": [
      ["red", "black", "yellow", "yellow", "yellow", "black", "black"],
      ["green", "black", "green", "green", "yellow", "green", "green"],
      ["yellow", "green", "yellow", "black", "red", "black"]
    ],
    "predecessors": {"0": [], "1": [0], "2": [1], "3": [], "4": [3, 5], "5": [], "6": [5]}
  },
  {
    "id": "board-129",
    "title": "Counterweight",
    "beltCapacity": 16,
    "boxSize": 3,
    "supplies": [
      [{"color": "green", "count": 9}, {"color": "orange", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "blue", "count": 9}, {"color": "red", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "green", "count": 9}, {"color": "yellow", "count": 9}, {"color": "orange", "count": 9}]
    ],
    "docks": [
      ["green", "yellow", "green", "yellow", "orange", "blue", "orange", "red", "orange"],
      ["red", "green", "green", "red", "yellow", "orange", "green", "blue", "red"],
      ["orange", "orange", "red", "green", "red", "blue", "green", "green", "green"]
    ],
    "trackShape": "delta",
    "pallets": [[1, 2]]
  },
  {
    "id": "board-130",
    "title": "Three dials",
    "beltCapacity": 16,
    "boxSize": 3,
    "supplies": [
      [{"color": "red", "count": 9}, {"color": "green", "count": 9}, {"color": "yellow", "count": 9}],
      [{"color": "blue", "count": 9}, {"color": "yellow", "count": 9}, {"color": "green", "count": 9}],
      [{"color": "yellow", "count": 9}, {"color": "red", "count": 9}, {"color": "red", "count": 9}]
    ],
    "docks": [
      ["green", "green", "yellow", "red", "red", "yellow", "red", "red", "yellow"],
      ["blue", "green", "yellow", "blue", "red", "blue", "yellow", "red", "green"],
      ["red", "green", "red", "yellow", "yellow", "green", "yellow", "red", "yellow"]
    ],
    "seals": [{"dock": 1, "after": {"dock": 0, "box": 1}}, {"dock": 2, "after": {"dock": 1, "box": 0}}]
  },
  {
    "id": "board-131",
    "title": "Conjunction",
    "beltCapacity": 19,
    "boxSize": 3,
    "supplies": [
      [{"color": "orange", "count": 6}, {"color": "orange", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "green", "count": 9}, {"color": "green", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "green", "count": 3}, {"color": "red", "count": 3}, {"color": "red", "count": 3}]
    ],
    "docks": [
      ["blue", "orange", "blue", "green", "orange", "orange", "red"],
      ["orange", "red", "red", "green", "blue", "green", "green"],
      ["red", "green", "green", "orange", "red", "green"]
    ],
    "trackShape": "kidney",
    "pairs": [[0, 3]]
  },
  {
    "id": "board-132",
    "title": "Lamps out, stars on",
    "beltCapacity": 14,
    "boxSize": 3,
    "supplies": [
      [{"color": "orange", "count": 9}, {"color": "blue", "count": 9}, {"color": "blue", "count": 9}],
      [{"color": "orange", "count": 9}, {"color": "red", "count": 9}, {"color": "red", "count": 9}],
      [{"color": "yellow", "count": 9}, {"color": "orange", "count": 9}]
    ],
    "docks": [
      ["orange", "blue", "yellow", "red", "red", "red", "yellow", "orange", "red"],
      ["orange", "red", "orange", "blue", "red", "blue", "orange", "orange", "orange"],
      ["orange", "yellow", "blue", "blue", "orange", "blue"]
    ],
    "pallets": [[0, 1]]
  }
];
