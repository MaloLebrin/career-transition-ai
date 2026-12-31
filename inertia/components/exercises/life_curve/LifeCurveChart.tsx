import type { LifeCurvePoint } from '#shared/types/exercise/tool'
import { lifeCurvePointText, lifeCurveSummary } from '#shared/helpers/exercise/life_curve_text'
import React from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

interface LifeCurveChartProps {
  /** Points triés par année. */
  points: LifeCurvePoint[]
}

/** Graphique de la courbe de vie (invitation à saisir tant qu'il y a moins de 2 points). */
export const LifeCurveChart: React.FC<LifeCurveChartProps> = ({ points }) => (
  <div
    data-testid="life-curve-chart"
    className="relative h-[450px] w-full min-w-0 bg-slate-50 rounded-[40px] border border-slate-100"
  >
    {points.length < 2 ? (
      <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center text-muted">
        <svg
          className="w-16 h-16 mx-auto mb-4 opacity-20"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z"
          />
        </svg>
        <p className="font-medium">Ajoutez au moins 2 points pour visualiser votre courbe</p>
      </div>
    ) : (
      <div className="absolute inset-0 p-6">
        {/* Le tracé n'est pas lisible par un lecteur d'écran : mêmes données, en texte. */}
        <div className="sr-only">
          <p>{lifeCurveSummary(points)}</p>
          <ol aria-label="Points de la courbe">
            {points.map((point, index) => (
              <li key={index}>{lifeCurvePointText(point)}</li>
            ))}
          </ol>
        </div>
        <div className="h-full w-full" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              accessibilityLayer={false}
              data={points}
              margin={{ top: 20, right: 30, left: 0, bottom: 20 }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="year"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fontWeight: 900, fill: '#64748b' }}
              />
              <YAxis
                domain={[0, 10]}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fontWeight: 900, fill: '#64748b' }}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: '16px',
                  border: 'none',
                  boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)',
                  fontWeight: 900,
                }}
                itemStyle={{ color: '#6366f1' }}
              />
              <ReferenceLine y={5} stroke="#cbd5e1" strokeDasharray="5 5" />
              <Line
                type="monotone"
                dataKey="satisfaction"
                stroke="#6366f1"
                strokeWidth={4}
                dot={{ r: 6, fill: '#6366f1', strokeWidth: 2, stroke: '#fff' }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    )}
  </div>
)
