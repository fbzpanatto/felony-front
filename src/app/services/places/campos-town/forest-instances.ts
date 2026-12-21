import * as T from 'three';

function upload(attribute: T.InstancedBufferAttribute, first: number, count: number) {
  let start = first * attribute.itemSize;
  let end = count * attribute.itemSize;
  // A skipped draw can still have a pending range.
  for (const pending of attribute.updateRanges) {
    start = Math.min(start, pending.start);
    end = Math.max(end, pending.start + pending.count);
  }
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(start, end - start);
  attribute.needsUpdate = true;
}

export class ForestInstances extends T.InstancedMesh {
  private matrixStart = -1;
  private colorStart = -1;

  write(slot: number, matrix: T.Matrix4, tone: T.Color) {
    if (this.matrixStart < 0) {
      const values = this.instanceMatrix.array;
      for (let i = 0; i < 16; i++) {
        if (Object.is(values[slot * 16 + i], Math.fround(matrix.elements[i]))) continue;
        this.matrixStart = slot;
        break;
      }
    }
    if (this.matrixStart >= 0) this.setMatrixAt(slot, matrix);
    const rgb = this.instanceColor?.array, offset = slot * 3;
    if (this.colorStart < 0) {
      if (rgb && Object.is(rgb[offset], Math.fround(tone.r)) && Object.is(rgb[offset + 1], Math.fround(tone.g)) &&
          Object.is(rgb[offset + 2], Math.fround(tone.b))) return;
      this.colorStart = slot;
    }
    this.setColorAt(slot, tone);
  }

  flush() {
    if (this.matrixStart >= 0) upload(this.instanceMatrix, this.matrixStart, this.count);
    if (this.colorStart >= 0) upload(this.instanceColor!, this.colorStart, this.count);
    this.matrixStart = this.colorStart = -1;
  }
}
