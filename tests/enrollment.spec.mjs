import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

test('first login and administrator enrollment in isolated lab',async({page},info)=>{
  const click=name=>page.getByRole('button',{name,exact:true}).click({timeout:8000});
  const login=async(id,pass)=>{
    await page.getByLabel('Officer ID').fill(id);
    await page.getByLabel('Password',{exact:true}).fill(pass);
    await click('Unlock vault');
  };
  const newPass='isolated test passphrase 412';
  async function setup(id){
    const password=readFileSync(join(process.env.QV_TEST_SETUP,id+'.txt'),'utf8').match(/Temporary password: (\S+)/)[1];
    await login(id,password);
    await expect(page.getByRole('heading',{name:'Set your password'})).toBeVisible();
    await page.getByLabel('New password').fill(newPass);
    await page.getByLabel('Confirm password').fill(newPass);
    await click('Save password and continue');
  }
  await page.goto('/');
  await setup('admin');
  await click('Create officer account');
  const form=page.locator('#new-officer');
  const roles=form.locator('[name=role] option:not([disabled])');
  await expect(roles).toHaveCount(6);
  await form.getByLabel('Full name').fill('Avery Lee');
  await form.getByLabel('Badge number').fill('LAB-742');
  await form.locator('[name=role]').selectOption('lead');
  await expect(form.locator('[data-account-id]')).toHaveText('qv-lab-742');
  await page.screenshot({path:info.outputPath('create-officer.png')});
  await form.getByLabel('Password',{exact:true}).fill(newPass);
  await click('Create account');
  await expect(page.locator('dialog')).toContainText('Officer account created');
  await click('Done');
  await expect(page.locator('.user')).toContainText('admin');
  await expect(page.locator('tr').filter({hasText:'Avery Lee'})).toContainText('Lead investigator');
  const pending=page.locator('.person').filter({hasText:'LAB-914'});
  if(await pending.count()){
    await pending.getByText('Review').click();
    await click('Approve account');
    await expect(page.locator('tr').filter({hasText:'LAB-914'})).toHaveCount(1);
  }
  await click('Sign out');
  await login('qv-lab-742',newPass);
  await expect(page.getByRole('button',{name:'Create case'})).toBeVisible();
  await click('Sign out');
  await setup('auditor');
  await click('Security review');
  await click('Run integrity checks');
  await expect(page.getByText('Database · Passed')).toBeVisible();
  await click('Sign out');
  await login('admin',newPass);
  await expect(page.getByRole('heading',{name:'Officer accounts'})).toBeVisible();
});
