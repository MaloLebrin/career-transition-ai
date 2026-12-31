import type { CandidateSynthesisPayload } from '#shared/types/employee_synthesis/payload'
import { renderToBuffer } from '@react-pdf/renderer'
import React from 'react'
import { SynthesisPdfDocument } from './employee_synthesis_pdf/index.js'

export class EmployeeSynthesisPdfService {
  public async generateShareablePdf(input: {
    payload: CandidateSynthesisPayload
  }): Promise<Uint8Array> {
    const buffer = await renderToBuffer(
      React.createElement(SynthesisPdfDocument, input.payload) as React.ReactElement<any>
    )
    return new Uint8Array(buffer)
  }
}
