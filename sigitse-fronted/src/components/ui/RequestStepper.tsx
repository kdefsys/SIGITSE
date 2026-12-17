import React from 'react';
import { RequestStatus } from '../../types';
import { getWorkflowProgress, WORKFLOW_STEP_LABELS } from '../../utils/request-workflow';
import { AlertCircleIcon, CheckIcon, ClockIcon } from './Icons';

export const RequestStepper: React.FC<{ status: RequestStatus }> = ({ status }) => {
  const progress = getWorkflowProgress(status);

  return (
    <ol className="ds-stepper" aria-label="Etapas del trámite ITSE">
      {WORKFLOW_STEP_LABELS.map((label, index) => {
        const stepNum = index + 1;
        let stateClass = '';
        let Icon = ClockIcon;

        if (status === RequestStatus.RECHAZADO && stepNum === 5) {
          stateClass = 'ds-stepper-item-danger';
          Icon = AlertCircleIcon;
        } else if (status === RequestStatus.APROBADO || stepNum < progress.step) {
          stateClass = 'ds-stepper-item-done';
          Icon = CheckIcon;
        } else if (stepNum === progress.step) {
          stateClass = status === RequestStatus.OBSERVADO ? 'ds-stepper-item-warn' : 'ds-stepper-item-current';
          Icon = status === RequestStatus.OBSERVADO ? AlertCircleIcon : ClockIcon;
        }

        return (
          <li key={label} className={`ds-stepper-item ${stateClass}`}>
            <span className="ds-stepper-head">
              <Icon size={13} />
              <span>
                {stepNum}. {label}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
};
