import React from 'react';
import { RequestStatus } from '../../types';
import { getWorkflowProgress, WORKFLOW_STEP_LABELS } from '../../utils/request-workflow';
import { AlertCircleIcon, CheckIcon, ClockIcon } from './Icons';

export const RequestStepper: React.FC<{ status: RequestStatus }> = ({ status }) => {
  const progress = getWorkflowProgress(status);

  return (
    <ol className="req-stepper" aria-label="Etapas del trámite ITSE">
      {WORKFLOW_STEP_LABELS.map((label, index) => {
        const stepNum = index + 1;
        let stateClass = '';
        let Icon = ClockIcon;

        if (status === RequestStatus.RECHAZADO && stepNum === 5) {
          stateClass = 'req-step-danger';
          Icon = AlertCircleIcon;
        } else if (status === RequestStatus.APROBADO || stepNum < progress.step) {
          stateClass = 'req-step-done';
          Icon = CheckIcon;
        } else if (stepNum === progress.step) {
          stateClass = status === RequestStatus.OBSERVADO ? 'req-step-warn' : 'req-step-current';
          Icon = status === RequestStatus.OBSERVADO ? AlertCircleIcon : ClockIcon;
        }

        return (
          <li key={label} className={`req-step ${stateClass}`}>
            <span className="req-step-head">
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
