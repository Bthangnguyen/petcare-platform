<?xml version="1.0" encoding="UTF-8"?>
<TestSuiteEntity>
   <description>UC02 Login test suite. Runs TC_UC02_01_LoginSuccess before TC_UC02_02_LoginWrongPassword so the failed-login counter resets to 0 on every suite run.</description>
   <name>TS_UC02_Login</name>
   <tag>UC02</tag>
   <isRerun>false</isRerun>
   <maxConcurrentInstances>1</maxConcurrentInstances>
   <numberOfRerun>0</numberOfRerun>
   <orchestration>CLASSIC</orchestration>
   <pageLoadTimeout>0</pageLoadTimeout>
   <pageLoadTimeoutDefault>true</pageLoadTimeoutDefault>
   <rerunFailedTestCasesOnly>false</rerunFailedTestCasesOnly>
   <rerunImmediately>false</rerunImmediately>
   <testSuiteGuid>d19c0004-0001-4b01-9c02-000000000301</testSuiteGuid>
   <testCaseLink>
      <guid>d19c0004-0002-4b01-9c02-000000000302</guid>
      <isReuseDriver>false</isReuseDriver>
      <isRun>true</isRun>
      <testCaseId>Test Cases/UC02_Login/TC_UC02_01_LoginSuccess</testCaseId>
      <usingDataBindingAtTestSuiteLevel>false</usingDataBindingAtTestSuiteLevel>
   </testCaseLink>
   <testCaseLink>
      <guid>d19c0004-0003-4b01-9c02-000000000303</guid>
      <isReuseDriver>false</isReuseDriver>
      <isRun>true</isRun>
      <testCaseId>Test Cases/UC02_Login/TC_UC02_02_LoginWrongPassword</testCaseId>
      <usingDataBindingAtTestSuiteLevel>false</usingDataBindingAtTestSuiteLevel>
   </testCaseLink>
</TestSuiteEntity>
