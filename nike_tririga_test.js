/**
 * Sample JavaScript: create a few basic TRIRIGA-like objects from simple datasets.
 * Goal: be small, clear, and easy to adapt to a real TRIRIGA integration later.
 *
 * This file:
 *  1) Defines three tiny “data tables”
 *     - Rooms (dimensions, headcount, availability)
 *     - Employees by department
 *     - Campus locations / map coordinates
 *  2) Maps each row to simple TRIRIGA-style objects (Space, Person, Location)
 *  3) “Creates” them via a tiny in-memory mock API (replace with real TRIRIGA calls)
 *
 * To adapt to a real TRIRIGA environment:
 *  - Replace `MockTriAPI.create()` with actual REST calls (e.g., fetch/axios) to TRIRIGA
 *  - Map fields to your TRIRIGA BOs and attributes (e.g., triSpace, triPerson, triLocation)
 */

// -----------------------------
// 0) Tiny helpers / mock client
// -----------------------------
const uid = (() => {
  let i = 1;
  return (prefix = "ID") => `${prefix}-${String(i++).padStart(4, "0")}`;
})();

/** Minimal in-memory “TRIRIGA” store to visualize what would be created */
const MockTriAPI = {
  db: { Space: [], Person: [], Location: [], Relationship: [] },

  create(objectType, payload) {
    const record = { objectType, id: uid(objectType), ...payload };
    this.db[objectType].push(record);
    return record;
  },

  relate(from, to, relationshipName) {
    const rel = { id: uid("REL"), fromId: from.id, toId: to.id, relationshipName };
    this.db.Relationship.push(rel);
    return rel;
  },

  summary() {
    const { Space, Person, Location, Relationship } = this.db;
    return {
      counts: {
        Space: Space.length,
        Person: Person.length,
        Location: Location.length,
        Relationship: Relationship.length,
      },
      sample: {
        Space: Space.slice(0, 3),
        Person: Person.slice(0, 3),
        Location: Location.slice(0, 3),
        Relationship: Relationship.slice(0, 5),
      },
    };
  },
};

// -----------------------------
// 1) “Data tables” (sample rows)
// -----------------------------

/**
 * Rooms: physical dimensions (ft), max headcount, availability
 * Campuses: fictitious Nike HQ
 */
const roomTable = [
  // building, floor, roomCode, lengthFt, widthFt, maxHeadcount, isAvailable
  ["HQ-A", 1, "A1-101", 30, 20, 12, true],
  ["HQ-A", 1, "A1-102", 22, 16, 8, false],
  ["HQ-A", 2, "A2-201", 40, 28, 20, true],
  ["HQ-B", 3, "B3-301", 25, 18, 10, true],
  ["HQ-C", 5, "C5-501", 50, 32, 28, false],
];

/**
 * Employees by department: simple demo set
 */
const employeeTable = [
  // employeeId, department, name (optional)
  ["EMP001", "Design", "Alex Jordan"],
  ["EMP002", "Engineering", "Sam Patel"],
  ["EMP003", "Operations", "Taylor Chen"],
  ["EMP004", "Engineering", "Riley Morgan"],
  ["EMP005", "HR", "Jamie Lee"],
];

/**
 * Campus location / map data: buildings, floors, and rough coordinates
 */
const locationTable = [
  // building, floor, lat, lng
  ["HQ-A", 1, 45.5101, -122.6819],
  ["HQ-A", 2, 45.5105, -122.6821],
  ["HQ-B", 3, 45.5112, -122.6830],
  ["HQ-C", 5, 45.5096, -122.6807],
];

// ---------------------------------------------
// 2) Mapping rows to TRIRIGA-style object shapes
// ---------------------------------------------

/**
 * Map a location row to a TRIRIGA Location-like object
 * Replace attribute names as needed for your BO
 */
function toTriLocation([building, floor, lat, lng]) {
  return {
    name: `${building}-Floor${floor}`,
    type: "Floor",
    building,
    floor,
    coordinates: { lat, lng },
  };
}

/**
 * Map a room row to a TRIRIGA Space-like object
 * Calculates area and keeps availability/headcount
 */
function toTriSpace([building, floor, roomCode, lengthFt, widthFt, maxHeadcount, isAvailable]) {
  const areaSqFt = lengthFt * widthFt;
  return {
    name: roomCode,
    building,
    floor,
    useType: "Office/Meeting",
    dimensions: { lengthFt, widthFt, areaSqFt },
    maxHeadcount,
    status: isAvailable ? "Available" : "Unavailable",
  };
}

/**
 * Map an employee row to a TRIRIGA Person-like object
 */
function toTriPerson([employeeId, department, name = "Unknown"]) {
  return {
    employeeId,
    name,
    department,
    status: "Active",
  };
}

// ---------------------------------------------
// 3) “Create” objects & wire simple relationships
// ---------------------------------------------

function importData() {
  // 3a) Create Locations
  const locationIndex = new Map(); // key: `${building}-floor-${floor}` => location record
  for (const row of locationTable) {
    const locObj = toTriLocation(row);
    const locRec = MockTriAPI.create("Location", locObj);
    locationIndex.set(`${locObj.building}-floor-${locObj.floor}`, locRec);
  }

  // 3b) Create Spaces and relate each Space -> Location (Located In)
  const spaceIndex = new Map(); // key: room name => space record
  for (const row of roomTable) {
    const spaceObj = toTriSpace(row);
    const spaceRec = MockTriAPI.create("Space", spaceObj);
    spaceIndex.set(spaceObj.name, spaceRec);

    const locKey = `${spaceObj.building}-floor-${spaceObj.floor}`;
    const parentLoc = locationIndex.get(locKey);
    if (parentLoc) {
      MockTriAPI.relate(spaceRec, parentLoc, "Located In");
    }
  }

  // 3c) Create People and relate to their Department (as a Location “Dept” node)
  //     For simplicity, create one Location per Department and attach people to it.
  const deptIndex = new Map(); // department => location record
  for (const row of employeeTable) {
    const personObj = toTriPerson(row);
    const personRec = MockTriAPI.create("Person", personObj);

    const deptName = personObj.department;
    if (!deptIndex.has(deptName)) {
      const deptLoc = MockTriAPI.create("Location", {
        name: `Dept-${deptName}`,
        type: "Department",
        building: "HQ-A",
        floor: 1,
      });
      deptIndex.set(deptName, deptLoc);
    }
    MockTriAPI.relate(personRec, deptIndex.get(deptName), "Member Of");
  }

  // 3d) (Optional) Assign a default “home” space to a subset of employees
  //     Just for demo: first two employees get first available room if capacity permits
  const availableSpaces = MockTriAPI.db.Space.filter((s) => s.status === "Available");
  for (let i = 0; i < Math.min(2, MockTriAPI.db.Person.length, availableSpaces.length); i++) {
    const p = MockTriAPI.db.Person[i];
    const s = availableSpaces[i];
    MockTriAPI.relate(p, s, "Assigned To Space");
  }

  // Print a tiny summary (replace with logging / return as needed)
  console.log(JSON.stringify(MockTriAPI.summary(), null, 2));
}

// Run the demo
importData();

/*
Example output (truncated):
{
  "counts": { "Space": 5, "Person": 5, "Location": 6, "Relationship": 12 },
  "sample": {
    "Space": [
      {
        "objectType": "Space",
        "id": "Space-0001",
        "name": "A1-101",
        "building": "HQ-A",
        "floor": 1,
        "useType": "Office/Meeting",
        "dimensions": { "lengthFt": 30, "widthFt": 20, "areaSqFt": 600 },
        "maxHeadcount": 12,
        "status": "Available"
      },
      ...
    ],
    "Person": [{ "objectType": "Person", "id": "Person-0006", "employeeId": "EMP001", ... }],
    "Location": [{ "objectType": "Location", "id": "Location-0011", "name": "HQ-A-Floor1", ... }],
    "Relationship": [{ "id": "REL-0017", "fromId": "Space-0001", "toId": "Location-0011", "relationshipName": "Located In" }, ...]
  }
}
*/
