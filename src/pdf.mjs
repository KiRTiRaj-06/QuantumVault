import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export function pdf(report,viewer,role,verified) {
  try{
    return execFileSync(process.env.QV_PYTHON||'python',[fileURLToPath(new URL('report.py',import.meta.url))],
      {input:JSON.stringify({...report,viewer,role,verified}),windowsHide:true,timeout:30000,maxBuffer:32*1024*1024});
  } catch {
    throw Object.assign(Error('Could not create PDF. Check Python and the ReportLab installation.'),{status:503});
  }
}
