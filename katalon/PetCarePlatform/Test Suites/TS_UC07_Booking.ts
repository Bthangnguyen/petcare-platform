<?xml version="1.0" encoding="UTF-8"?>
<TestSuiteEntity>
   <description>UC07 Book appointment test suite (basic booking flow and concurrent slot conflict handling).</description>
   <name>TS_UC07_Booking</name>
   <tag>UC07</tag>
   <isRerun>false</isRerun>
   <maxConcurrentInstances>1</maxConcurrentInstances>
   <numberOfRerun>0</numberOfRerun>
   <orchestration>CLASSIC</orchestration>
   <pageLoadTimeout>0</pageLoadTimeout>
   <pageLoadTimeoutDefault>true</pageLoadTimeoutDefault>
   <rerunFailedTestCasesOnly>false</rerunFailedTestCasesOnly>
   <rerunImmediately>false</rerunImmediately>
   <testSuiteGuid>d20c0004-0001-4b01-9c07-000000000701</testSuiteGuid>
   <testCaseLink>
      <guid>d20c0004-0002-4b01-9c07-000000000702</guid>
      <isReuseDriver>false</isReuseDriver>
      <isRun>true</isRun>
      <testCaseId>Test Cases/UC07_Booking/TC_UC07_01_BookSlotSuccess</testCaseId>
      <usingDataBindingAtTestSuiteLevel>false</usingDataBindingAtTestSuiteLevel>
   </testCaseLink>
   <testCaseLink>
      <guid>d20c0004-0003-4b01-9c07-000000000703</guid>
      <isReuseDriver>false</isReuseDriver>
      <isRun>true</isRun>
      <testCaseId>Test Cases/UC07_Booking/TC_UC07_02_SlotTakenConflict</testCaseId>
      <usingDataBindingAtTestSuiteLevel>false</usingDataBindingAtTestSuiteLevel>
   </testCaseLink>
</TestSuiteEntity>
