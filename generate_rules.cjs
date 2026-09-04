const fs = require('fs');

let checks = [];
for(let i=0; i<50; i++) {
  checks.push(`(materials.size() > ${i} ? isValidMaterial(materials[${i}]) : true)`);
}
const func = `
    function isValidMaterial(mat) {
      return mat.keys().hasOnly(['materialId', 'name', 'unit', 'quantityPerCombo']) &&
             mat.materialId is string && mat.materialId.size() > 0 && mat.materialId.size() <= 128 &&
             mat.name is string && mat.name.size() > 0 && mat.name.size() <= 200 &&
             mat.unit is string && mat.unit.size() > 0 && mat.unit.size() <= 50 &&
             mat.quantityPerCombo is number && mat.quantityPerCombo > 0;
    }

    function areMaterialsValid(materials) {
      return materials.size() <= 50 &&
             ${checks.join(' &&\n             ')};
    }
`;

console.log(func);
